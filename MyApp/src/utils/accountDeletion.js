import AsyncStorage from '@react-native-async-storage/async-storage';
import {API_BASE_URL} from '../config/config';
import {requestJson} from './patientData';

export const ACCOUNT_KEYS = ['userToken','userData','userEmail','rememberMe','rememberedEmail'];
export async function submitAccountDeletion(password) {
  const token=await AsyncStorage.getItem('userToken');
  if (!/^\d+\.[a-f0-9]{64}$/.test(token || '')) throw new Error('Please sign in again before deleting your account.');
  const result=await requestJson(`${API_BASE_URL}/api/account`,{
    method:'DELETE',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},
    body:JSON.stringify({accountId:token.split('.')[0],password,confirmation:true}),
  });
  if(result.deleted !== true) throw new Error('The server did not confirm account deletion. Please try again.');
  return {...result,deletedSession:token};
}
export async function clearDeletedSession(token) {
  const current=await AsyncStorage.getItem('userToken');
  if(current && current !== token) return false;
  const cached=await AsyncStorage.getItem('userData');
  if(!current && cached) {try {const user=JSON.parse(cached);if(String(user.id || user.user_id) !== token.split('.')[0]) return false;} catch {}}
  await AsyncStorage.multiRemove(ACCOUNT_KEYS);
  return true;
}
function resetRoot(navigation,route) {
  let root=navigation;
  const seen=new Set();
  while(root && !seen.has(root)) {
    seen.add(root);
    const parent=root.getParent?.();
    if(!parent || seen.has(parent)) break;
    root=parent;
  }
  root?.reset({index:0,routes:[route]});
}

export const resetToLogin = navigation => resetRoot(navigation,{name:'Login'});
export const resetToDeletedAccount = (navigation,params) => resetRoot(navigation,{name:'AccountDeleted',params});
export async function clearDeletedAccountData(accountId) {
  const token=await AsyncStorage.getItem('userToken');
  if(token && token.split('.')[0] !== String(accountId)) return false;
  return clearDeletedSession(token || `${accountId}.deleted`);
}
