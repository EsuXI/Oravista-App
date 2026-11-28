// Deterministic request and interaction regressions. No live accounts or server writes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '..');
const dependency = createRequire(path.join(process.env.ORAVISTA_TEST_DEPS || root, 'package.json'));
const babel = dependency('@babel/core');
const React = dependency('react');
const response = (data, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => data });
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const cleanups = [];
function harness() {
  cleanups.push(() => { for (const cell of cells) cell?.cleanup?.(); });
  let cells = [], cursor = 0, effects = [], cache = new Map(), tree, renderFn;
  const storage = new Map([['userData', JSON.stringify({ id: 7, email: 'patient@example.test' })]]);
  const calls = [], links = [], alerts = [];
  const navigation = { navigate: (...args) => calls.push(args), replace: (...args) => calls.push(args), reset: (...args) => calls.push(args), goBack: () => calls.push(['back']), getParent: () => navigation };
  const react = { ...React,
    useState: initial => {
      const index = cursor++;
      if (!(index in cells)) cells[index] = typeof initial === 'function' ? initial() : initial;
      return [cells[index], value => { cells[index] = typeof value === 'function' ? value(cells[index]) : value; }];
    },
    useRef: initial => { const index = cursor++; return cells[index] ?? (cells[index] = { current: initial }); },
    useCallback: f => f, useMemo: f => f(),
    useEffect: (f, deps) => {
      const index = cursor++, previous = cells[index];
      if (!previous || deps?.some((d, i) => d !== previous.deps?.[i])) {
        previous?.cleanup?.(); const value = { deps }; cells[index] = value;
        effects.push(() => { value.cleanup = f(); });
      }
    },
  };
  const native = { StyleSheet: { create: x => x }, Platform: { OS: 'android' },
    Dimensions: { get: () => ({ width: 320, height: 640 }) },
    Linking: { openURL: async url => links.push(url) }, Alert: { alert: (...args) => alerts.push(args) },
    Animated: { View: 'AnimatedView', Value: class {}, timing: () => ({ start() {} }) },
    PanResponder: { create: () => ({ panHandlers: {} }) },
  };
  for (const name of ['View','Text','TouchableOpacity','ScrollView','TextInput','Image','Modal','ActivityIndicator','FlatList','RefreshControl','StatusBar','KeyboardAvoidingView','Switch']) native[name] = name;
  const mocks = {
    react, 'react-native': native,
    'expo-print': {printToFileAsync: async () => ({uri:'file:///report.pdf'})},
    'expo-file-system/legacy': { documentDirectory: 'file:///documents/', getInfoAsync: async () => ({exists:true,size:1024,isDirectory:false}), makeDirectoryAsync: async () => {}, copyAsync: async () => {} },
    'expo-sharing': {isAvailableAsync: async () => true, shareAsync: async () => {}},
    '@expo/vector-icons': { Ionicons: 'Icon' },
    '@react-navigation/native': { useNavigation: () => navigation, useFocusEffect: f => react.useEffect(f, []), usePreventRemove: () => {} },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 24, bottom: 34 }) },
    '@react-native-async-storage/async-storage': { getItem: async key => storage.get(key) || null, setItem: async (key, value) => storage.set(key, value), removeItem: async key => storage.delete(key), multiRemove: async keys => keys.forEach(key => storage.delete(key)) },
    'react-native-calendars': { Calendar: 'Calendar' },
    'expo-image-picker': { requestMediaLibraryPermissionsAsync: async () => ({ granted: true }), launchImageLibraryAsync: async () => ({ canceled: false, assets: [{ uri: 'file:///photo.jpg', mimeType: 'image/jpeg' }] }) },
  };
  function load(filename) {
    filename = path.resolve(root, filename);
    if (/\.(png|jpg)$/.test(filename)) return filename;
    if (path.extname(filename)==='.json') return JSON.parse(fs.readFileSync(filename,'utf8'));
    if (!path.extname(filename)) filename += '.js';
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} }; cache.set(filename, module);
    const code = babel.transformSync(fs.readFileSync(filename, 'utf8'), { filename, configFile: false, babelrc: false, plugins: [dependency.resolve('@babel/plugin-transform-modules-commonjs'), [dependency.resolve('@babel/plugin-transform-react-jsx'), { runtime: 'classic' }]] }).code;
    const requireLocal = name => name.startsWith('.') ? load(path.resolve(path.dirname(filename), name)) : mocks[name] || (() => { throw new Error(`Missing stub: ${name}`); })();
    vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename })(requireLocal, module, module.exports);
    return module.exports;
  }
  function render() { cursor = 0; tree = renderFn(); return tree; }
  return { load, calls, links, alerts, storage, mocks,
    mount: (name, props = {}) => { const Component = load(`src/screens/${name}.js`).default; renderFn = () => Component({ navigation, ...props }); return render(); },
    render, runEffects: async () => { for (const effect of effects.splice(0)) effect(); await flush(); return render(); },
    dispose: () => { for (const cell of cells) cell?.cleanup?.(); },
    tree: () => tree,
  };
}
function all(node) {
  if (!node || typeof node !== 'object') return [];
  return [node, ...[node.props?.children].flat(Infinity).flatMap(all)];
}
function text(node) { return typeof node === 'string' ? node : [node?.props?.children].flat(Infinity).map(n => typeof n === 'string' || typeof n === 'number' ? String(n) : n && typeof n === 'object' ? text(n) : '').join(''); }
const button = (h, label) => all(h.tree()).find(n => n.type === 'TouchableOpacity' && text(n) === label);
const alert = h => all(h.tree()).find(n => n.props?.visible && n.props?.title && n.props?.onPrimaryPress);
const errorView = h => all(h.tree()).find(n => n.props?.message && n.props?.onRetry);
test.afterEach(() => { for (const cleanup of cleanups.splice(0)) cleanup(); global.fetch = originalFetch; });
const originalFetch = global.fetch;

test('network helper rejects HTTP errors, invalid JSON and malformed lists', async () => {
  const { requestJson, requireArray } = harness().load('src/utils/patientData.js');
  global.fetch = async () => response({ message: 'Unavailable' }, 503);
  await assert.rejects(requestJson('https://example.test'), /Unavailable/);
  global.fetch = async () => ({ ok: true, json: async () => { throw new Error('HTML'); } });
  await assert.rejects(requestJson('https://example.test'), /unreadable/);
  assert.throws(() => requireArray({ message: 'error' }, 'appointments'), /unexpected/);
});

test('billing fallback runs only on 404 and never substitutes appointment status for payment status', async () => {
  const { loadBillings } = harness().load('src/utils/patientData.js');
  let calls = 0;
  global.fetch = async () => { calls++; return response({}, 500); };
  await assert.rejects(loadBillings('https://example.test', 7)); assert.equal(calls, 1);
  calls = 0;
  global.fetch = async () => ++calls === 1 ? response({}, 404) : response([{ id: 1, amount: 0, base_price: 500, status: 'Completed' }]);
  const data = await loadBillings('https://example.test', 7);
  assert.equal(data.records[0].amount, 0);
  assert.equal(data.records[0].status, 'Not provided'); assert.equal(data.totalOutstanding, null);
});

test('files, dates and prices handle missing data, Philippine midnight and 12/24-hour times', () => {
  const p = harness().load('src/utils/patientData.js');
  assert.equal(p.fileUrl({ notes: 'receipt' }, 'https://example.test'), null);
  assert.equal(p.fileUrl('javascript:alert(1)', 'https://example.test'), null);
  assert.equal(p.fileUrl('/uploads/a.pdf', 'https://example.test/'), 'https://example.test/uploads/a.pdf');
  assert.equal(p.clinicDate(new Date('2026-09-24T17:00:00Z')), '2026-09-25');
  assert.equal(p.validBirthDate('2026-02-31'), false);
  assert.equal(p.validBirthDate('2024-02-29'), true);
  assert.equal(p.validBirthDate('2999-01-01'), false);
  assert.equal(p.timeMinutes('13:30:00'), 810); assert.equal(p.timeMinutes('01:30 PM'), 810);
  assert.equal(p.timeMinutes('25:00'), null); assert.equal(p.timeMinutes('12:00 AM'), 0);
  assert.equal(p.money(null), 'Not available'); assert.equal(p.money(0), '₱0.00');
});

test('upcoming visit is the nearest future appointment, not the first descending server result', () => {
  const { nextAppointment } = harness().load('src/utils/patientData.js');
  const appointments = [
    { id: 1, appointment_date: '2026-10-03', appointment_time: '10:00 AM', status: 'Pending' },
    { id: 2, appointment_date: '2026-09-26', appointment_time: '11:00:00', status: 'Confirmed' },
    { id: 3, appointment_date: '2026-09-24', appointment_time: '10:00 AM', status: 'Pending' },
  ];
  assert.equal(nextAppointment(appointments, new Date('2026-09-25T02:00:00Z')).id, 2);
});

test('record and billing failures display retry states instead of empty records/zero balance', async () => {
  for (const name of ['RecordsScreen', 'BillingsScreen', 'AppointmentsScreen']) {
    const h = harness(); global.fetch = async () => response({ message: 'Test outage' }, 500);
    h.mount(name); await h.runEffects();
    const error = errorView(h) || all(all(h.tree()).find(n => n.type === 'FlatList')?.props.ListHeaderComponent).find(n => n.props?.message && n.props?.onRetry);
    if(name === 'RecordsScreen') assert.ok(error.props.message.includes('unavailable'));
    else assert.equal(error.props.message, 'Test outage');
    assert.ok(!text(h.tree()).includes('₱0.00'));
  }
});

test('profile upload failure stops the profile save and reports the failed operation', async () => {
  const h = harness(), urls = [];
  global.fetch = async url => {
    urls.push(url);
    return url.includes('user-profile') ? response({ id: 7, email: 'patient@example.test', first_name: 'Patient', last_name: 'Example' }) : response({ message: 'Upload unavailable' }, 500);
  };
  h.mount('EditProfileScreen'); await h.runEffects();
  await all(h.tree()).find(n => n.props?.accessibilityLabel === 'Change profile photo').props.onPress(); h.render();
  await button(h, 'Save Changes').props.onPress(); h.render();
  await alert(h).props.onPrimaryPress(); h.render();
  assert.ok(!urls.some(url => url.includes('update-profile')));
  assert.equal(alert(h).props.title, 'Update Not Completed');
  assert.equal(alert(h).props.message, 'Upload unavailable');
});

test('profile saves preserve medical fields and synchronize both cached name formats', async () => {
  const h = harness(); let payload;
  global.fetch = async (url, options) => {
    if (url.includes('user-profile')) return response({ id: 7, email: 'patient@example.test', first_name: 'Patient', last_name: 'Example', blood_type: 'A+', allergies: 'Existing allergy', insurance: 'Existing insurer', policy_number: 'TEST', password: 'fixture-only-server-field' });
    payload = JSON.parse(options.body); return response({ message: 'Saved' });
  };
  h.mount('EditProfileScreen'); await h.runEffects();
  all(h.tree()).find(n => n.props?.accessibilityLabel === 'e.g. Student, Engineer').props.onChangeText('Student'); h.render();
  await button(h, 'Save Changes').props.onPress(); h.render();
  await alert(h).props.onPrimaryPress(); h.render();
  assert.equal(payload.occupation, 'Student');
  assert.equal(payload.allergies, undefined); assert.equal(payload.policy_number, undefined);
  assert.equal(JSON.parse(h.storage.get('userData')).allergies, 'Existing allergy');
  const cached = JSON.parse(h.storage.get('userData'));
  assert.equal(cached.first_name, cached.firstName); assert.equal(alert(h).props.title, 'Profile Updated');
  assert.equal(cached.password, undefined);
});

test('services book buttons carry the selected branch and use the shared booking prices', () => {
  const h = harness(); h.mount('ServicesScreen', { route: { params: { tab: 'branches' } } });
  const buttons = all(h.tree()).filter(n => n.type === 'TouchableOpacity' && text(n).includes('Book at this Branch'));
  buttons[2].props.onPress(); assert.deepEqual(h.calls[0], ['Booking', { initialBranch: 'Angeles' }]);
  const service = harness(); service.mount('ServicesScreen');
  assert.ok(text(service.tree()).includes('Starts ₱500')); assert.ok(!text(service.tree()).includes('SPECIAL OFFER'));
});

test('home empty-state button opens booking and unavailable settings have no fake switches', () => {
  const h = harness(); h.mount('HomeScreen');
  // Initial load shows a spinner instead of a premature empty state.
  assert.ok(!text(h.tree()).includes('No upcoming appointments scheduled.'));
  const settings = harness(); settings.mount('SettingsScreen');
  assert.equal(all(settings.tree()).filter(n => n.type === 'Switch').length, 0);
  assert.ok(text(settings.tree()).includes('Notification controls are coming soon.'));
  button(settings, 'Contact a Branch').props.onPress();
  assert.deepEqual(settings.calls[0], ['Services', { tab: 'branches' }]);
});

async function chooseBooking(h, route = {}) {
  h.mount('BookingScreen', { route: { params: { initialBranch: 'Gil Puyat, Pasay', ...route } } });
  await h.runEffects();
  for (const label of ['Choose a category', 'General Dentistry', 'Choose service', 'Oral Prophylaxis • Starts ₱500 (0.5hr)', 'Choose a dentist', 'Auto-assigned']) {
    assert.ok(button(h, label), `Missing booking control: ${label}`);
    button(h, label).props.onPress(); h.render();
  }
  const { clinicDate } = h.load('src/utils/patientData.js');
  const date = clinicDate(new Date(Date.now() + 86400000));
  all(h.tree()).find(n => n.type === 'Calendar').props.onDayPress({ dateString: date }); h.render();
  await h.runEffects();
  return date;
}

test('failed availability blocks booking, retry recovers and uses the correct endpoints', async () => {
  const h = harness(), urls = []; let failing = true;
  global.fetch = async url => {
    urls.push(url);
    return url.includes('check-availability') && failing ? response({ message: 'Slots unavailable' }, 503) : response([]);
  };
  await chooseBooking(h);
  assert.equal(button(h, 'Confirm Booking').props.disabled, true);
  assert.equal(errorView(h).props.message, 'Slots unavailable');
  assert.ok(urls.some(url => url.includes('/api/user-appointments/7')));
  failing = false; await errorView(h).props.onRetry(); h.render();
  assert.ok(!errorView(h));
  const slot = all(h.tree()).find(n => n.type === 'TouchableOpacity' && text(n).trim() === '10:00 AM');
  assert.ok(slot && !slot.props.disabled); slot.props.onPress(); h.render();
  assert.equal(button(h, 'Confirm Booking').props.disabled, false);
});

test('an unavailable reschedule cannot create a new booking', async () => {
  const h = harness(); let posts = 0;
  global.fetch = async (url, options) => { if(options?.method === 'POST') posts++; return response([]); };
  h.mount('BookingScreen', {route:{params:{rescheduleId:4}}}); await h.runEffects(); await h.runEffects();
  assert.ok(errorView(h));
  assert.equal(posts,0);
  h.dispose();
});

test('notification read failures leave the notification unread', async () => {
  const h = harness();
  global.fetch = async (url, options) => options?.method === 'PUT' ? response({ message: 'Cannot save' }, 500)
    : response(url.includes('/notifications/') ? [{ id: 3, is_read: false, title: 'Visit reminder' }] : []);
  h.mount('HomeScreen'); await h.runEffects();
  const list = all(h.tree()).find(n => n.type === 'FlatList');
  assert.equal(list.props.data[0].is_read, false);
  await button(h, 'Mark all as read').props.onPress(); h.render();
  assert.ok(errorView(h).props.message.includes('Could not mark'));
  assert.ok(button(h, 'Mark all as read')); // It remains unread and can be retried.
  h.dispose();
});

test('a stale availability response cannot overwrite the newly selected day', async () => {
  const h = harness(); let resolveOld;
  const { clinicDate } = h.load('src/utils/patientData.js');
  const oldDay = clinicDate(new Date(Date.now() + 86400000));
  global.fetch = async url => {
    if (!url.includes('check-availability')) return response([]);
    if (url.includes(oldDay)) return await new Promise(resolve => { resolveOld = resolve; });
    return response([{ time: '10:00:00', service: 'Extraction' }]);
  };
  await chooseBooking(h);
  const nextDay = clinicDate(new Date(Date.now() + 2 * 86400000));
  all(h.tree()).find(n => n.type === 'Calendar').props.onDayPress({ dateString: nextDay }); h.render();
  await h.runEffects();
  resolveOld(response([])); await flush(); h.render();
  const slot = all(h.tree()).find(n => n.type === 'TouchableOpacity' && text(n).startsWith('10:00 AM'));
  assert.equal(slot.props.disabled, true);
  h.dispose();
});

test('remembered email never bypasses sign-in through AuthGate', async () => {
  const h = harness(); h.storage.set('rememberMe', 'true');
  h.mount('../navigation/AuthGate'); await h.runEffects();
  assert.deepEqual(h.calls, [['Login']]);
});

test('profile upload accepts the server imagePath and saves a remote URL', async () => {
  const h = harness(); let saved;
  global.fetch = async (url, options) => {
    if (url.includes('user-profile')) return response({ id: 7, email: 'patient@example.test', first_name: 'Patient', last_name: 'Example' });
    if (url.includes('upload-profile-picture')) return response({ imagePath: 'uploads/test-photo.jpg' });
    saved = JSON.parse(options.body); return response({ message: 'Saved' });
  };
  h.mount('EditProfileScreen'); await h.runEffects();
  await all(h.tree()).find(n => n.props?.accessibilityLabel === 'Change profile photo').props.onPress(); h.render();
  await button(h, 'Save Changes').props.onPress(); h.render();
  await alert(h).props.onPrimaryPress(); h.render();
  assert.equal(saved, undefined); // Photo-only edits use the upload endpoint, not an information overwrite.
  assert.equal(alert(h).props.title, 'Profile Updated');
});


test('Home shows the saved profile photo, opens Profile, and falls back if the image fails', async () => {
  const h = harness();
  h.storage.set('userData', JSON.stringify({ id: 7, first_name: 'Preview', profile_picture: '/uploads/avatar.jpg' }));
  global.fetch = async () => response([]);
  h.mount('HomeScreen');
  await h.runEffects();
  const photo = all(h.tree()).find(n => n.type === 'Image');
  assert.match(photo.props.source.uri, /\/uploads\/avatar.jpg$/);
  const profile = all(h.tree()).find(n => n.props?.accessibilityLabel === 'Open your profile');
  profile.props.onPress();
  assert.deepEqual(h.calls.at(-1), ['Profile', { screen: 'ProfileMain' }]);
  photo.props.onError(); h.render();
  assert.equal(all(h.tree()).some(n => n.type === 'Image'), false);
  h.dispose();
});

test('appointment management reveals labeled eligible actions and loads ten visits at a time', async () => {
  const h = harness();
  const visits = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, service_type: 'Cleaning', appointment_date: '2026-12-01', status: i === 1 ? 'Confirmed' : 'Pending' }));
  global.fetch = async () => response(visits);
  h.mount('AppointmentsScreen'); await h.runEffects();
  const list = () => all(h.tree()).find(n => n.type === 'FlatList');
  assert.equal(list().props.data.length, 10);
  assert.ok(!text(list().props.renderItem({ item: visits[0] })).includes('Cancel'));
  button(h, 'Manage').props.onPress(); h.render();
  const cancel = all(list().props.renderItem({ item: visits[0] })).find(n => n.type === 'TouchableOpacity' && text(n) === 'Cancel');
  cancel.props.onPress(); h.render();
  assert.equal(alert(h).props.title, 'Cancel Appointment');
  const reschedule = all(list().props.renderItem({ item: visits[1] })).find(n => n.type === 'TouchableOpacity' && text(n) === 'Reschedule');
  reschedule.props.onPress();
  assert.deepEqual(h.calls.at(-1), ['Booking', { rescheduleId: 2 }]);
  all(list().props.ListFooterComponent()).find(n => n.type === 'TouchableOpacity' && text(n) === 'Next').props.onPress(); h.render();
  assert.equal(list().props.data.length, 2);
  assert.equal(list().props.data[0].id, 11);
  all(all(h.tree()).find(n => n.props?.testID === 'top-pagination')).find(n => n.type === 'TouchableOpacity' && text(n) === 'Previous').props.onPress(); h.render();
  assert.equal(list().props.data.length, 10);
  button(h, 'Cancel').props.onPress(); h.render();
  assert.ok(!text(list().props.renderItem({ item: visits[1] })).includes('Reschedule'));
});

test('billing shows twenty records initially and expands without losing record access', async () => {
  const h = harness();
  global.fetch = async () => response({ records: Array.from({ length: 22 }, (_, i) => ({ id: i + 1, title: `Service ${i + 1}`, amount: 100, status: 'Paid' })), totalOutstanding: 0 });
  h.mount('BillingsScreen'); await h.runEffects();
  assert.ok(!text(h.tree()).includes('Service 21'));
  button(h, 'Show 20 more bills').props.onPress(); h.render();
  assert.ok(text(h.tree()).includes('Service 22'));
  assert.equal(button(h, 'Show 20 more bills'), undefined);
  const record = all(h.tree()).find(n => n.type === 'TouchableOpacity' && text(n).includes('Record #22'));
  record.props.onPress(); h.render();
  assert.ok(alert(h));
});


test('records paginate ten at a time in both directions and search resets the page', async () => {
  const h = harness();
  global.fetch = async () => response(Array.from({length:21}, (_, i) => ({id:i+1,file_name:`Record ${i+1}.pdf`,upload_date:'2026-10-01',file_path:'/uploads/test.pdf'})));
  h.mount('RecordsScreen'); await h.runEffects();
  const list = () => all(h.tree()).find(n => n.type === 'FlatList');
  const pageButton = (position, label) => all(position === 'ListHeaderComponent' ? all(h.tree()).find(n => n.props?.testID === 'top-pagination') : list().props[position]()).find(n => n.type === 'TouchableOpacity' && text(n) === label);
  assert.equal(list().props.data.length,10);
  assert.equal(pageButton('ListHeaderComponent','Previous').props.disabled,true);
  pageButton('ListFooterComponent','Next').props.onPress(); h.render();
  assert.equal(list().props.data[0].id,11);
  pageButton('ListHeaderComponent','Next').props.onPress(); h.render();
  assert.equal(list().props.data.length,1);
  assert.equal(pageButton('ListFooterComponent','Next').props.disabled,true);
  all(h.tree()).find(n => n.type === 'TextInput').props.onChangeText('Record 1.pdf'); h.render(); await h.runEffects();
  assert.equal(list().props.data[0].id,1);
  assert.equal(list().props.data.length,1);
});

test('Home reads the same appointments and displays the nearest eligible future visit', async () => {
  const h = harness();
  global.fetch = async url => response(url.includes('user-appointments') ? [
    {id:1,service_type:'Later visit',status:'Confirmed',appointment_date:'2099-12-31',appointment_time:'10:00:00'},
    {id:2,service_type:'Nearest visit',status:'Approved',appointment_date:'2099-01-01',appointment_time:'10:00:00'},
    {id:3,service_type:'Cancelled visit',status:'Cancelled',appointment_date:'2098-01-01'},
  ] : []);
  h.mount('HomeScreen'); await h.runEffects();
  const content = text(h.tree());
  assert.ok(content.indexOf('Nearest visit') < content.indexOf('Later visit'));
  h.dispose();
});


test('empty appointment and record lists hide both pagination controls', async () => {
  for (const screen of ['AppointmentsScreen','RecordsScreen']) {
    const h = harness(); global.fetch = async () => response([]);
    h.mount(screen); await h.runEffects();
    const list = all(h.tree()).find(n => n.type === 'FlatList');
    if(screen === 'AppointmentsScreen') assert.equal(list.props.ListHeaderComponent, undefined);
    const top = all(h.tree()).find(n => n.props?.testID === 'top-pagination');
    for (const pager of [top,list.props.ListFooterComponent()]) {
      const controls = all(pager).filter(n => n.type === 'TouchableOpacity');
      assert.equal(controls.length,0);
    }
  }
});

test('confirmed appointments expose both actions and late visits allow reschedule', async () => {
  const h = harness(); global.fetch = async () => response([]);
  h.mount('AppointmentsScreen'); await h.runEffects(); button(h,'Manage').props.onPress(); h.render();
  const list = all(h.tree()).find(n => n.type === 'FlatList');
  for (const status of ['Confirmed','Late / No Show']) {
    const row = list.props.renderItem({item:{id:9,status,service_type:'Cleaning',appointment_date:'2099-01-01'}});
    const actions = all(row).filter(n => n.type === 'TouchableOpacity');
    if(status === 'Confirmed') assert.ok(actions.some(n => text(n) === 'Cancel'));
    actions.find(n => text(n) === 'Reschedule').props.onPress();
    assert.deepEqual(h.calls.at(-1),['Booking',{rescheduleId:9}]);
  }
});

function fill(h,placeholder,value) {
  const node=all(h.tree()).find(n=>n.props?.placeholder===placeholder);
  (node.props.onChangeText || node.props.setValue)(value); h.render();
}
test('patient login opens verification without storing a session or receiving the code',async()=>{
 const h=harness();let payload;
 global.fetch=async(url,options)=>{payload=JSON.parse(options.body);return {...response({user:{id:7,role:'patient'},challengeId:'opaque-login'}),text:async()=>JSON.stringify({user:{id:7,role:'patient'},challengeId:'opaque-login'})};};
 h.mount('LoginScreen');fill(h,'Enter your email','patient@example.test');fill(h,'Enter your password','OldPassword1!');
 await button(h,'Login').props.onPress();h.render();
 assert.equal(payload.password,'OldPassword1!');assert.equal(h.storage.get('userToken'),undefined);
 assert.equal(h.calls[0][0],'OtpVerification');assert.equal(h.calls[0][1].challengeId,'opaque-login');assert.equal(h.calls[0][1].generatedOtp,undefined);
});
test('verification uses server response, never a locally matching code',async()=>{
 const h=harness();const requests=[];
 global.fetch=async(url,options)=>{requests.push([url,JSON.parse(options.body)]);return response({message:'Invalid or expired code.'},400);};
 h.mount('OtpVerificationScreen',{route:{params:{email:'patient@example.test',challengeId:'opaque-login'}}});
 all(h.tree()).find(n=>n.type==='TextInput').props.onChangeText('123456');h.render();
 await button(h,'Verify & Proceed').props.onPress();h.render();
 assert.ok(requests[0][0].endsWith('/api/verify-otp'));assert.equal(requests[0][1].code,'123456');assert.equal(requests[0][1].challengeId,'opaque-login');
 assert.equal(h.calls.length,0);assert.equal(h.storage.get('userToken'),undefined);assert.match(alert(h).props.message,/Invalid/);
 global.fetch=async()=>response({token:'verified-session',user:{id:7,role:'patient'}});
 await button(h,'Verify & Proceed').props.onPress();h.render();
 assert.equal(h.storage.get('userToken'),'verified-session');assert.equal(h.calls[0][0].routes[0].name,'Home');
});
test('recovery code delivery accepts an opaque challenge',async()=>{
 const h=harness();global.fetch=async()=>({ok:true,text:async()=>JSON.stringify({challengeId:'recovery-challenge'})});
 h.mount('ForgotPasswordScreen');fill(h,'Enter your registered email','patient@example.test');await button(h,'Send Code').props.onPress();
 assert.equal(h.alerts[0][0],'Code Sent');h.alerts[0][2][0].onPress();assert.equal(h.calls[0][1].challengeId,'recovery-challenge');assert.equal(h.calls[0][1].isResetFlow,true);
});
test('recovery verification passes server proof to reset and reset submits that proof',async()=>{
 const h=harness();global.fetch=async()=>response({verificationToken:'recovery-proof'});
 h.mount('OtpVerificationScreen',{route:{params:{email:'patient@example.test',challengeId:'recovery',isResetFlow:true}}});
 all(h.tree()).find(n=>n.type==='TextInput').props.onChangeText('123456');h.render();await button(h,'Verify & Proceed').props.onPress();
 assert.equal(h.calls[0][0],'ResetPassword');assert.equal(h.calls[0][1].verificationToken,'recovery-proof');
 const next=harness();let payload;
 global.fetch=async(url,options)=>{payload=JSON.parse(options.body);return {ok:false,text:async()=>JSON.stringify({message:'Expired proof'})};};
 next.mount('ResetPasswordScreen',{route:{params:h.calls[0][1]}});fill(next,'Enter new password','NewPassword1!');fill(next,'Confirm new password','NewPassword1!');await button(next,'Reset Password').props.onPress();
 assert.equal(payload.verificationToken,'recovery-proof');assert.equal(next.calls.length,0);
});
test('password change requests a purpose-specific challenge and passes current password',async()=>{
 const h=harness();let payload;
 global.fetch=async(url,options)=>{payload=JSON.parse(options.body);return {...response({challengeId:'change-challenge'}),headers:{get:()=> 'application/json'}};};
 h.mount('ChangePasswordScreen');await h.runEffects();fill(h,'Enter current password','OldPassword1!');fill(h,'Enter new password','NewPassword1!');fill(h,'Confirm new password','NewPassword1!');
 await button(h,'Verify & Update').props.onPress();assert.equal(payload.action,'change_password');assert.equal(h.calls[0][1].challengeId,'change-challenge');assert.equal(h.calls[0][1].oldPassword,'OldPassword1!');
});
test('inactive Google auth action is removed from registration and login',()=>{
 for(const screen of ['RegisterScreen','LoginScreen']) {const h=harness();h.mount(screen);assert.ok(!text(h.tree()).includes('Google'));}
});
test('session transport sends credentials only to our API and handles session expiry',async()=>{
 const h=harness();h.storage.set('userToken','fixture-session');const requests=[];
 global.fetch=async(url,options)=>{requests.push({url,options});return {status:200};};
 const {installAuthFetch,onSessionExpired}=h.load('src/utils/authFetch');const {API_BASE_URL}=h.load('src/config/config');
 installAuthFetch();await global.fetch(API_BASE_URL+'/api/patient-records/7');await global.fetch('https://example.test/api/records');
 assert.equal(requests[0].options.headers.get('Authorization'),'Bearer fixture-session');assert.equal(requests[1].options.headers,undefined);
 let expired=false;onSessionExpired(()=>{expired=true;});global.fetch=async()=>({status:401,clone:()=>({json:async()=>({code:'SESSION_EXPIRED'})})});installAuthFetch();
 await global.fetch(API_BASE_URL+'/api/patient-records/7');assert.equal(expired,true);assert.equal(h.storage.has('userToken'),false);
});


test('Records health sections collapse independently and files without IDs expand individually', async () => {
  const h=harness();
  global.fetch=async url => response(url.includes('patient-records/') ? [
    {file_name:'one.pdf',file_path:'uploads/one.pdf'},
    {file_name:'two.pdf',file_path:'uploads/two.pdf'}
  ] : url.includes('/analytics') ? {brushing_frequency:2} : url.includes('patient-final-diagnoses') ? [] : {risk_score:10});
  h.mount('RecordsScreen');await h.runEffects();
  const list=()=>all(h.tree()).find(n=>n.type==='FlatList');
  const header=()=>all(list().props.ListHeaderComponent);
  const toggle=label=>header().find(n=>n.props?.accessibilityLabel===label);
  assert.equal(toggle('Health Context and Lifestyle').props.accessibilityState.expanded,false);
  assert.equal(toggle('AI Assessment').props.accessibilityState.expanded,false);
  toggle('Health Context and Lifestyle').props.onPress();h.render();
  assert.equal(toggle('Health Context and Lifestyle').props.accessibilityState.expanded,true);
  assert.equal(toggle('AI Assessment').props.accessibilityState.expanded,false);
  const row=i=>all(list().props.renderItem({item:list().props.data[i]})).find(n=>n.props?.accessibilityState?.expanded!==undefined);
  row(0).props.onPress();h.render();
  assert.equal(row(0).props.accessibilityState.expanded,true);
  assert.equal(row(1).props.accessibilityState.expanded,false);
});


test('health service retries one transient gateway failure but never retries denied access', async () => {
  const {fetchPatientHealth}=harness().load('src/utils/patientRecords');
  let calls=0;
  global.fetch=async()=>++calls===1 ? response({},503) : response({brushing_frequency:2});
  assert.equal((await fetchPatientHealth(7,'analytics')).brushing_frequency,2);
  assert.equal(calls,2);
  calls=0;global.fetch=async()=>{calls++;return response({},403);};
  await assert.rejects(fetchPatientHealth(7,'analytics'),/sign in again/);
  assert.equal(calls,1);
  calls=0;global.fetch=async()=>{calls++;return response({},503);};
  await assert.rejects(fetchPatientHealth(7,'analytics'),/temporarily unavailable/);
  assert.equal(calls,2);
});

test('medical report is retained and verified before an external viewer can receive it', async () => {
  const h=harness(),files=new Map([['file:///print/source.pdf',2048]]),events=[];let corrupt=false;
  Object.assign(h.mocks['expo-file-system/legacy'],{
    getInfoAsync:async uri=>({exists:files.has(uri),size:files.get(uri)||0,isDirectory:false}),
    makeDirectoryAsync:async uri=>events.push(['mkdir',uri]),
    copyAsync:async({from,to})=>{events.push(['copy',from,to]);files.set(to,corrupt ? 0 : files.get(from));},
  });
  const {retainMedicalReport}=h.load('src/utils/reportFile');
  const saved=await retainMedicalReport('file:///print/source.pdf',7,123);
  assert.equal(saved,'file:///documents/medical-reports/King_Epres_Patient_Report_7_123.pdf');
  assert.equal(files.get(saved),2048);assert.equal(events[0][0],'mkdir');
  await assert.rejects(retainMedicalReport('file:///missing.pdf',7),/missing or empty/);
  corrupt=true;
  await assert.rejects(retainMedicalReport('file:///print/source.pdf',7,456),/completely/);
});

test('attachments become usable while health service is still pending', async () => {
  const h=harness();let release;
  const delayed=new Promise(resolve=>{release=resolve;});
  global.fetch=async url=>url.includes('/api/patient/get/') ? delayed :
    response(url.includes('patient-records/') ? [{id:1,file_name:'record.pdf'}] : []);
  h.mount('RecordsScreen');await h.runEffects();
  const list=all(h.tree()).find(n=>n.type==='FlatList');
  assert.equal(list.props.data[0].file_name,'record.pdf');
  assert.ok(all(list.props.ListHeaderComponent).some(n=>n.props?.accessibilityLabel==='Loading health information'));
  release(response({}));await flush();h.render();
});

test('Android selection bypasses the crashing native cropper and remains an unsaved draft', async () => {
  const h=harness();let options;const requests=[];
  h.mocks['expo-image-picker'].launchImageLibraryAsync=async value=>{
    options=value;return {canceled:false,assets:[{uri:'file:///photo.jpg',mimeType:'image/jpeg'}]};
  };
  global.fetch=async(url,init)=>{requests.push([url,init]);return response({id:7,email:'patient@example.test',first_name:'Patient',last_name:'Example'});};
  h.mount('EditProfileScreen');await h.runEffects();
  await all(h.tree()).find(n=>n.props?.accessibilityLabel==='Change profile photo').props.onPress();h.render();
  assert.equal(options.allowsEditing,false);
  assert.ok(text(h.tree()).includes('Photo preview'));
  assert.ok(!requests.some(([url])=>url.includes('upload-profile-picture')));
  button(h,'Cancel Photo').props.onPress();h.render();
  assert.ok(!text(h.tree()).includes('Photo preview'));
});


test('clinic medical PDF keeps saved findings and never fills uncollected history answers', () => {
 const { medicalReportHtml } = harness().load('src/utils/patientRecords.js');
 const html = medicalReportHtml('Test <Patient>', {
  analytics:{age:22,sex:'Female'},risk:{health_grade:'At Risk'},
  diagnoses:[{id:3,ai_findings:{human_verified:true,annotations:[{name:'Retained finding'}]},clinical_notes:'Saved notes'},
   {id:4,ai_findings:{human_verified:false,annotations:[{name:'Unverified prediction'}]}}],
 }, new Date('2026-10-24'), {phone:'09000000000',branch:'Gil Puyat, Pasay'});
 assert.match(html,/KING EPRES DENTAL CLINIC/);
 assert.match(html,/Test &lt;Patient&gt;/);
 assert.match(html,/09000000000/);
 assert.match(html,/Retained finding/);
 assert.match(html,/Saved notes/);
 assert.doesNotMatch(html,/Unverified prediction|checked|STI Sta|0874D/);
});


test('stalled report generation times out without publishing a late PDF and permits retry', async () => {
 const h = harness();
 const { generateMedicalReport, withDeadline } = h.load('src/utils/reportGeneration.js');
 let finishOldPrint, saved = [];
 const services = {
  available: async () => true,
  fetchData: async () => ({ analytics:{}, risk:{}, diagnoses:[] }),
  print: () => new Promise(resolve => {finishOldPrint=resolve;}),
  retain: async uri => { saved.push(uri); return uri; },
  deadline: (operation, ms, message) => withDeadline(operation, 15, message),
 };
 await assert.rejects(generateMedicalReport({id:7}, services), /Free some device storage/);
 const uri = await generateMedicalReport({id:7}, {...services,print:async()=>({uri:'file:///retry.pdf'})});
 assert.equal(uri,'file:///retry.pdf');
 finishOldPrint({uri:'file:///old.pdf'}); await flush();
 assert.deepEqual(saved,['file:///retry.pdf']);
 await assert.rejects(generateMedicalReport({id:7}, {...services,available:async()=>false}), /not available/);
});


test('Records restores the report action after failure and shares only a successful retry', async () => {
 const h=harness();
 const generation=h.load('src/utils/reportGeneration.js');
 generation.generateMedicalReport=async()=>{throw new Error('Generating the PDF took too long. Free some device storage, then try again.');};
 const shared=[];h.mocks['expo-sharing'].shareAsync=async uri=>shared.push(uri);
 global.fetch=async url=>response(url.includes('oral-health-risk')?{}:url.includes('analytics')?{}:[]);
 h.mount('RecordsScreen');await h.runEffects();await flush();h.render();
 const generate=()=>all(all(h.tree()).find(n=>n.type==='FlatList')?.props.ListHeaderComponent).find(n=>n.props?.accessibilityLabel==='Generate medical report PDF');
 assert.equal(generate().props.disabled,false);
 await generate().props.onPress();h.render();
 assert.equal(alert(h).props.title,'Could Not Generate Report');
 assert.equal(generate().props.disabled,false);assert.deepEqual(shared,[]);
 alert(h).props.onPrimaryPress();
 generation.generateMedicalReport=async()=> 'file:///verified-retry.pdf';
 await generate().props.onPress();h.render();
 assert.deepEqual(shared,['file:///verified-retry.pdf']);
 assert.equal(generate().props.disabled,false);
});

test('Android and iOS service catalogs retain offer details and send numeric booking estimates', async () => {
  const h=harness();
  const {SERVICE_CATEGORIES,PRICING_NOTICE}=h.load('src/data/clinicCatalog.js');
  const services=Object.values(SERVICE_CATEGORIES).flat();
  assert.deepEqual(Array.from(services,service=>service.basePrice),[500,500,700,4000,1000,3500,null,null,null,3500,null]);
  assert.equal(services.find(service=>service.name==='Orthodontics Installation').price,'₱4,000 down payment');
  assert.match(services.find(service=>service.name==='Restoration').priceNote,/Front tooth: minimum ₱700/);
  assert.match(PRICING_NOTICE,/cash payments/);
  const requests=[];
  global.fetch=async(url,options)=>{
    if(options?.method==='POST'){requests.push(JSON.parse(options.body));return response({booking_ref:'OV-PRICE'});}
    return response([]);
  };
  await chooseBooking(h);
  const slot=all(h.tree()).find(node=>node.type==='TouchableOpacity' && text(node).trim()==='10:00 AM');
  slot.props.onPress();h.render();
  button(h,'Confirm Booking').props.onPress();h.render();
  await button(h,'Confirm & Book').props.onPress();h.render();
  assert.equal(requests.length,1);
  assert.equal(requests[0].amount,500);
  assert.equal(requests[0].basePrice,500);
  assert.equal(alert(h).props.title,'Appointment Requested');
});

test('mobile appointment summaries never present an unquoted service as free', async () => {
  const h=harness();
  const {appointmentPrice}=h.load('src/utils/appointmentPricing.js');
  assert.equal(appointmentPrice({service_type:'Root Canal Treatment',amount:0,status:'Confirmed'}),'Awaiting clinic quote');
  assert.equal(appointmentPrice({service_type:'Dentures',amount:0,billing_status:'Paid'}),'₱0.00');
  assert.equal(appointmentPrice({service_type:'Orthodontics Installation',amount:4000,status:'Pending'}),'₱4,000.00 down payment');
  assert.equal(appointmentPrice({service_type:'Braces Installation',amount:35000,status:'Confirmed'}),'₱35,000.00');
  const date=new Date(Date.now()+86400000).toISOString().slice(0,10);
  global.fetch=async url=>response(url.includes('/user-appointments/') ? [{id:9,service_type:'Root Canal (RCT)',amount:0,status:'Confirmed',appointment_date:date,appointment_time:'10:00 AM'}] : []);
  h.mount('HomeScreen');await h.runEffects();await h.runEffects();
  assert.ok(text(h.tree()).includes('Awaiting clinic quote'));
  assert.ok(!text(h.tree()).includes('₱0.00'));
});

const deletionSession='7.'+'a'.repeat(64);
function deleteForm(platform='android') {
  const h=harness();h.mocks['react-native'].Platform.OS=platform;
  h.storage.set('userToken',deletionSession);h.storage.set('userEmail','patient@example.test');h.storage.set('rememberedEmail','patient@example.test');h.storage.set('rememberMe','true');
  h.mount('DeleteAccountScreen');return h;
}
const deletionInput=h=>all(h.tree()).find(node=>node.type==='TextInput');
function typeDeletionPassword(h,value='OldPassword1!'){deletionInput(h).props.onChangeText(value);h.render();}
test('Settings opens account deletion and both platforms keep password confirmation keyboard-accessible',()=>{
 const settings=harness();settings.mount('SettingsScreen');
 all(settings.tree()).find(node=>node.props?.text==='Delete Account').props.onPress();
 assert.deepEqual(settings.calls,[['DeleteAccount']]);
 for(const platform of ['android','ios']){
   const h=deleteForm(platform);assert.equal(h.tree().type,'KeyboardAvoidingView');assert.equal(h.tree().props.behavior,platform==='ios'?'padding':'height');
   assert.equal(deletionInput(h).props.secureTextEntry,true);
   assert.equal(button(h,'Permanently Delete Account').props.disabled,true);
   const reveal=all(h.tree()).find(node=>node.props?.accessibilityLabel==='Show password');reveal.props.onPress();h.render();
   assert.equal(deletionInput(h).props.secureTextEntry,false);
   button(h,'Cancel').props.onPress();assert.deepEqual(h.calls,[['back']]);
 }
});
test('account deletion requires a password, shows errors and preserves the session on cancellation or wrong password',async()=>{
 let writes=0;global.fetch=async()=>{writes++;return response({message:'Incorrect current password.'},401);};
 const h=deleteForm();await button(h,'Permanently Delete Account').props.onPress();h.render();
 assert.equal(writes,0);typeDeletionPassword(h);await button(h,'Permanently Delete Account').props.onPress();h.render();
 assert.equal(writes,1);assert.ok(text(h.tree()).includes('Incorrect current password.'));
 assert.equal(h.storage.get('userToken'),deletionSession);assert.deepEqual(h.calls,[]);
 button(h,'Cancel').props.onPress();assert.equal(writes,1);
});
test('confirmed deletion submits once, clears only its session, and resets to a public success screen',async()=>{
 const h=deleteForm();let resolve,requests=[];
 global.fetch=async(url,options)=>{requests.push({url,options});return new Promise(done=>{resolve=done;});};
 typeDeletionPassword(h);const first=button(h,'Permanently Delete Account').props.onPress();await flush();h.render();
 await all(h.tree()).find(node=>node.props?.accessibilityLabel==='Permanently Delete Account').props.onPress();assert.equal(requests.length,1);assert.equal(button(h,'Cancel').props.disabled,true);
 const body=JSON.parse(requests[0].options.body);assert.equal(requests[0].options.method,'DELETE');assert.equal(body.accountId,'7');assert.equal(body.password,'OldPassword1!');assert.equal(body.confirmation,true);
 resolve(response({deleted:true,cleanupPending:false}));await first;h.render();await h.runEffects();
 for(const key of ['userToken','userData','userEmail','rememberedEmail','rememberMe'])assert.equal(h.storage.has(key),false,key);
 assert.equal(h.calls.at(-1)[0].routes[0].name,'AccountDeleted');
 assert.ok(!JSON.stringify(h.calls).includes('OldPassword1!'));assert.ok(!JSON.stringify(h.calls).includes(deletionSession));
});
test('deletion failures, incomplete responses and throttling never claim success or remove saved login data',async()=>{
 for(const [status,data] of [[503,{message:'Try later'}],[200,{}],[429,{message:'Too many incorrect passwords.',retryAfter:900}]]){
  const h=deleteForm();global.fetch=async()=>response(data,status);typeDeletionPassword(h);
  await button(h,'Permanently Delete Account').props.onPress();h.render();
  assert.equal(h.storage.get('userToken'),deletionSession);assert.deepEqual(h.calls,[]);
  assert.ok(!text(h.tree()).includes('Your account has been deleted'));
  if(status===429)assert.equal(button(h,'Permanently Delete Account').props.disabled,true);
 }
});
test('an older deletion response cannot clear a newer patient session',async()=>{
 const h=deleteForm();let finish;global.fetch=async()=>new Promise(resolve=>{finish=resolve;});typeDeletionPassword(h);
 const pending=button(h,'Permanently Delete Account').props.onPress();await flush();
 const newer='8.'+'b'.repeat(64);h.storage.set('userToken',newer);h.storage.set('userData',JSON.stringify({id:8,email:'other@example.test'}));
 finish(response({deleted:true}));await pending;h.render();await h.runEffects();
 assert.equal(h.storage.get('userToken'),newer);assert.deepEqual(h.calls,[]);
});
test('post-deletion device cleanup failures go to a public retry screen and never resubmit deletion',async()=>{
 const h=deleteForm();global.fetch=async()=>response({deleted:true,cleanupPending:true});
 h.mocks['@react-native-async-storage/async-storage'].multiRemove=async()=>{throw Error('storage unavailable');};
 typeDeletionPassword(h);await button(h,'Permanently Delete Account').props.onPress();h.render();await h.runEffects();
 const target=h.calls.at(-1)[0].routes[0];assert.equal(target.name,'AccountDeleted');assert.equal(target.params.localCleanupPending,true);
 const success=harness();success.storage.set('userToken',deletionSession);success.mount('AccountDeletedScreen',{route:{params:target.params}});
 await button(success,'Continue to Sign In').props.onPress();success.render();assert.equal(success.calls.at(-1)[0].routes[0].name,'Login');
 assert.equal(success.storage.has('userToken'),false);
});

const termsChoice=h=>all(h.tree()).find(node=>node.props?.accessibilityLabel==='Agree to Terms and Conditions');
const privacyChoice=h=>all(h.tree()).find(node=>node.props?.accessibilityLabel==='Consent to personal and health information processing');
const registrationAction=h=>all(h.tree()).find(node=>node.props?.accessibilityLabel==='Create Account');
function fillRegistration(h){
  for(const [placeholder,value] of [['Enter your first name','Test'],['Enter your last name','Patient'],['Enter your email','test@example.test'],['Enter your phone number','09123456789'],['Create a password','StrongPassword1!'],['Confirm your password','StrongPassword1!']])fill(h,placeholder,value);
}
function agreeToRegistration(h){termsChoice(h).props.onPress();h.render();privacyChoice(h).props.onPress();h.render();}

test('registration shows the phone contact purpose and leaves both agreements unchecked until explicitly selected',async()=>{
  const h=harness();let writes=0;global.fetch=async()=>{writes++;return response({});};h.mount('RegisterScreen');
  assert.equal(termsChoice(h).props.accessibilityState.checked,false);assert.equal(privacyChoice(h).props.accessibilityState.checked,false);
  assert.equal(registrationAction(h).props.disabled,true);assert.match(text(h.tree()),/phone number to contact you about appointments and your care/);
  const read=all(h.tree()).find(node=>node.props?.accessibilityLabel==='Read Terms and Conditions');read.props.onPress();h.render();
  assert.deepEqual(h.calls,[['LegalDocument',{document:'terms'}]]);assert.equal(termsChoice(h).props.accessibilityState.checked,false);
  fillRegistration(h);await registrationAction(h).props.onPress();h.render();assert.equal(writes,0);
  termsChoice(h).props.onPress();h.render();assert.equal(registrationAction(h).props.disabled,true);
  await registrationAction(h).props.onPress();assert.equal(writes,0);
});

test('registration requires both choices, records their displayed versions for Android and iOS and prevents duplicate submits',async()=>{
  for(const platform of ['android','ios']){
    const h=harness();h.mocks['react-native'].Platform.OS=platform;h.mount('RegisterScreen');fillRegistration(h);agreeToRegistration(h);
    let complete;const requests=[];global.fetch=async(url,options)=>{requests.push({url,options});return new Promise(resolve=>{complete=resolve;});};
    const action=registrationAction(h).props.onPress;const pending=action();await action();h.render();
    assert.equal(requests.length,1);assert.equal(registrationAction(h).props.disabled,true);assert.equal(termsChoice(h).props.disabled,true);
    const body=JSON.parse(requests[0].options.body),policies=h.load('src/data/registrationPolicies.json');
    assert.equal(body.legalAcceptance.termsAccepted,true);assert.equal(body.legalAcceptance.privacyConsent,true);assert.equal(body.legalAcceptance.source,platform);
    assert.equal(body.legalAcceptance.termsVersion,policies.documents.terms.version);assert.equal(body.legalAcceptance.privacyVersion,policies.documents.privacy.version);
    assert.equal(body.legalAcceptance.acceptedAt,undefined);assert.equal(body.phone,'09123456789');
    complete(response({message:'Registration successful!'},201));await pending;h.render();assert.equal(h.alerts.at(-1)[0],'Account Created!');
  }
});

test('unchecking either agreement disables registration again without creating an account',()=>{
  const h=harness();h.mount('RegisterScreen');fillRegistration(h);agreeToRegistration(h);assert.equal(registrationAction(h).props.disabled,false);
  privacyChoice(h).props.onPress();h.render();assert.equal(registrationAction(h).props.disabled,true);
  privacyChoice(h).props.onPress();h.render();termsChoice(h).props.onPress();h.render();assert.equal(registrationAction(h).props.disabled,true);
});

test('stale policies clear both choices and cannot produce a registration success alert',async()=>{
  const h=harness();h.mount('RegisterScreen');fillRegistration(h);agreeToRegistration(h);
  global.fetch=async()=>response({code:'LEGAL_VERSION_CHANGED',message:'Review updated policies'},409);
  await registrationAction(h).props.onPress();h.render();
  assert.equal(termsChoice(h).props.accessibilityState.checked,false);assert.equal(privacyChoice(h).props.accessibilityState.checked,false);
  assert.equal(registrationAction(h).props.disabled,true);assert.equal(h.alerts.length,0);
  assert.ok(all(h.tree()).some(node=>node.props?.text?.includes('Update OraVista')));
});

test('registration errors stay on their actual fields and never appear as false success',async()=>{
  const h=harness();h.mount('RegisterScreen');fillRegistration(h);agreeToRegistration(h);
  global.fetch=async()=>response({message:'Please confirm consent',errors:{privacy:'Privacy confirmation required'}},400);
  await registrationAction(h).props.onPress();h.render();
  assert.ok(all(h.tree()).some(node=>node.props?.text==='Privacy confirmation required'));assert.equal(h.alerts.length,0);
  global.fetch=async()=>response({message:'Please try again later'},503);
  await registrationAction(h).props.onPress();h.render();assert.ok(all(h.tree()).some(node=>node.props?.text==='Please try again later'));
  assert.equal(h.alerts.length,0);
});

test('legal documents remain readable without signing in and opening contacts does not transmit form data',async()=>{
  const h=harness();h.storage.clear();h.mount('LegalDocumentScreen',{route:{params:{document:'privacy'}}});
  assert.match(text(h.tree()),/Health information is sensitive personal information/);assert.match(text(h.tree()),/does not automatically send your personal or health information/);
  assert.deepEqual(h.links,[]);assert.equal(h.storage.size,0);
  const contact=all(h.tree()).find(node=>node.props?.accessibilityLabel==='Contact Pasay Branch');await contact.props.onPress();
  assert.deepEqual(h.links,['https://www.facebook.com/kedentalclinic']);button(h,'Done').props.onPress();assert.deepEqual(h.calls,[['back']]);
  const settings=harness();settings.mount('SettingsScreen');button(settings,'Privacy Notice').props.onPress();
  assert.deepEqual(settings.calls,[['LegalDocument',{document:'privacy'}]]);
});
