import React, {useEffect,useRef,useState} from 'react';
import {View,Text,StyleSheet,TextInput,TouchableOpacity,ScrollView,KeyboardAvoidingView,Platform,ActivityIndicator} from 'react-native';
import {usePreventRemove} from '@react-navigation/native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Ionicons} from '@expo/vector-icons';
import ScreenBackground from '../components/ScreenBackground';
import ScreenHeader from '../components/ScreenHeader';
import {colors} from '../theme/colors';
import {fonts} from '../theme/fonts';
import {submitAccountDeletion,clearDeletedSession,resetToDeletedAccount} from '../utils/accountDeletion';

export default function DeleteAccountScreen({navigation}) {
  const insets=useSafeAreaInsets();
  const [password,setPassword]=useState('');
  const [showPassword,setShowPassword]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [deleted,setDeleted]=useState(null);
  const [retryUntil,setRetryUntil]=useState(0);
  const [clock,setClock]=useState(Date.now);
  const busyRef=useRef(false);
  const active=useRef(true);
  usePreventRemove(busy || !!deleted,({data})=>{
    const route=data.action.payload?.routes?.[0]?.name;
    if(data.action.type==='RESET' && (route==='Login' || (deleted && route==='AccountDeleted'))) navigation.dispatch(data.action);
  });
  useEffect(()=>()=>{active.current=false;},[]);
  useEffect(()=>{
    if(!retryUntil) return;
    const timer=setInterval(()=>{const current=Date.now();setClock(current);if(current>=retryUntil) clearInterval(timer);},1000);
    return ()=>clearInterval(timer);
  },[retryUntil]);
  const waitSeconds=Math.max(0,Math.ceil((retryUntil-clock)/1000));
  const leave=()=>{if(!busyRef.current && !deleted) navigation.goBack();};
  const remove=async()=>{
    if(busyRef.current || deleted || waitSeconds) return;
    if(!password) {setError('Enter your current OraVista password.');return;}
    busyRef.current=true;setBusy(true);setError('');
    try {
      const result=await submitAccountDeletion(password);
      if(!active.current) {await clearDeletedSession(result.deletedSession);return;}
      setPassword('');setShowPassword(false);setDeleted(result);
    } catch(failure) {
      if(active.current) {
        setError(failure.message || 'Unable to confirm account deletion. Please try again.');
        if(failure.status===429) {const until=Date.now()+(failure.retryAfter || 900)*1000;setRetryUntil(until);setClock(Date.now());}
      }
    } finally {
      busyRef.current=false;
      if(active.current) setBusy(false);
    }
  };
  useEffect(()=>{
    if(!deleted || busy) return;
    let current=true;
    (async()=>{
      let localCleanupPending=false;
      try {if(!await clearDeletedSession(deleted.deletedSession)) return;}
      catch {localCleanupPending=true;}
      if(current && active.current) resetToDeletedAccount(navigation,{
        accountId:deleted.deletedSession.split('.')[0],cleanupPending:!!deleted.cleanupPending,localCleanupPending,
      });
    })();
    return ()=>{current=false;};
  },[deleted,busy,navigation]);
  return <KeyboardAvoidingView style={styles.container} behavior={Platform.OS==='ios'?'padding':'height'}>
    <ScreenBackground />
    <ScreenHeader title="Delete Account" showBack={!busy && !deleted} />
    <ScrollView keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={[styles.content,{paddingBottom:insets.bottom+28}]}>
      <View style={styles.card}>
        <View style={styles.icon}><Ionicons name="trash-outline" size={34} color="#B42318" /></View>
        <Text accessibilityRole="header" style={styles.title}>Permanently delete your account?</Text>
          <Text style={styles.paragraph}>This permanently removes your app sign-in, saved sessions, app contact details, profile photo and notifications. This action cannot be undone.</Text>
          <View style={styles.notice}>
            <Text style={styles.noticeTitle}>What the clinic keeps</Text>
            <Text style={styles.paragraph}>Required medical and billing records, including the patient details needed to identify them, remain with King Epres Dental Clinic under its retention obligations. Contact the clinic about retained records and your privacy rights.</Text>
            <Text style={styles.paragraph}>Deleting app access does not cancel existing clinic appointments.</Text>
          </View>
          <Text style={styles.label}>Current OraVista Password</Text>
          <View style={styles.inputRow}>
            <TextInput accessibilityLabel="Current OraVista Password" style={styles.input} value={password} onChangeText={value=>{setPassword(value);setError('');}} secureTextEntry={!showPassword} autoCapitalize="none" autoCorrect={false} textContentType="password" autoComplete="current-password" maxLength={128} editable={!busy} placeholder="Enter your current password" placeholderTextColor={colors.muted} />
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={showPassword?'Hide password':'Show password'} disabled={busy} onPress={()=>setShowPassword(value=>!value)} style={styles.eye}><Ionicons name={showPassword?'eye-off-outline':'eye-outline'} size={23} color={colors.accent}/></TouchableOpacity>
          </View>
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          {waitSeconds>0 && <Text style={styles.paragraph}>Try again in {Math.ceil(waitSeconds/60)} minute(s).</Text>}
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Permanently Delete Account" disabled={busy || !!deleted || !password || waitSeconds>0} accessibilityState={{disabled:busy || !!deleted || !password || waitSeconds>0,busy}} onPress={remove} style={[styles.danger,(busy || !password || waitSeconds>0) && styles.disabled]}>
            {busy?<ActivityIndicator color="#FFFFFF"/>:<Text style={styles.dangerText}>Permanently Delete Account</Text>}
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" disabled={busy || !!deleted} onPress={leave} style={styles.cancel}><Text style={styles.cancelText}>Cancel</Text></TouchableOpacity>
      </View>
    </ScrollView>
  </KeyboardAvoidingView>;
}
const styles=StyleSheet.create({
  container:{flex:1,backgroundColor:colors.canvas},
  content:{padding:20,maxWidth:600,width:'100%',alignSelf:'center'},
  card:{backgroundColor:colors.surface,borderWidth:1,borderColor:colors.border,borderRadius:20,padding:20},
  icon:{alignSelf:'center',padding:14,borderRadius:18,backgroundColor:'#FEF3F2',marginBottom:16},
  title:{fontFamily:fonts.bold,fontSize:21,lineHeight:29,color:colors.ink,textAlign:'center',marginBottom:14},
  paragraph:{fontFamily:fonts.regular,fontSize:14,lineHeight:21,color:colors.muted,marginBottom:12},
  notice:{backgroundColor:colors.input,borderRadius:14,padding:14,marginBottom:18},
  noticeTitle:{fontFamily:fonts.bold,color:colors.ink,fontSize:15,marginBottom:8},
  label:{fontFamily:fonts.semiBold,color:colors.ink,fontSize:14,marginBottom:8},
  inputRow:{flexDirection:'row',alignItems:'center',borderWidth:1,borderColor:colors.border,borderRadius:14,marginBottom:12},
  input:{flex:1,minWidth:0,color:colors.ink,fontFamily:fonts.regular,fontSize:15,padding:14,minHeight:52},
  eye:{minWidth:48,minHeight:48,justifyContent:'center',alignItems:'center'},
  error:{fontFamily:fonts.regular,color:'#B42318',fontSize:13,lineHeight:20,marginBottom:12},
  danger:{backgroundColor:'#B42318',borderRadius:14,minHeight:52,padding:14,alignItems:'center',justifyContent:'center',marginTop:8},
  dangerText:{fontFamily:fonts.bold,fontSize:15,color:'#FFFFFF',textAlign:'center'},
  disabled:{opacity:0.5},
  cancel:{backgroundColor:colors.aquaSoft,borderRadius:14,minHeight:50,padding:14,alignItems:'center',justifyContent:'center',marginTop:12},
  cancelText:{fontFamily:fonts.semiBold,fontSize:15,color:colors.ink},
  primary:{backgroundColor:colors.primary,borderRadius:14,minHeight:52,padding:14,alignItems:'center',justifyContent:'center',marginTop:8},
  primaryText:{fontFamily:fonts.bold,fontSize:15,color:colors.ink,textAlign:'center'},
});

export {styles as deletionStyles};
