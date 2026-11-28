import React, {useRef,useState} from 'react';
import {View,Text,ScrollView,TouchableOpacity,ActivityIndicator} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Ionicons} from '@expo/vector-icons';
import ScreenBackground from '../components/ScreenBackground';
import ScreenHeader from '../components/ScreenHeader';
import {colors} from '../theme/colors';
import {deletionStyles as styles} from './DeleteAccountScreen';
import {clearDeletedAccountData,resetToLogin} from '../utils/accountDeletion';

export default function AccountDeletedScreen({navigation,route}) {
  const insets=useSafeAreaInsets();
  const [error,setError]=useState(route?.params?.localCleanupPending?'Your account is deleted. Tap Continue to Sign In to clear this device’s saved sign-in.':'');
  const [busy,setBusy]=useState(false);
  const pending=useRef(false);
  const finish=async()=>{
    if(pending.current) return;
    pending.current=true;setBusy(true);setError('');
    try {
      if(await clearDeletedAccountData(route?.params?.accountId)) resetToLogin(navigation);
    } catch {setError('This device could not clear its saved sign-in. Please try again.');}
    finally {pending.current=false;setBusy(false);}
  };
  return <View style={styles.container}>
    <ScreenBackground /><ScreenHeader title="Account Deleted" />
    <ScrollView contentContainerStyle={[styles.content,{paddingBottom:insets.bottom+28}]}>
      <View style={styles.card}>
        <View style={styles.icon}><Ionicons name="checkmark-circle-outline" size={34} color={colors.accent} /></View>
        <Text accessibilityRole="header" style={styles.title}>Your account has been deleted</Text>
        <Text style={styles.paragraph}>Your OraVista sign-in has been permanently removed and your sessions have ended. Required clinic records remain protected with King Epres Dental Clinic.</Text>
        {route?.params?.cleanupPending && <Text style={styles.paragraph}>Removal of your stored profile photo is still being completed.</Text>}
        <Text style={styles.paragraph}>Your existing clinic appointments have not been cancelled. Contact the clinic if you need to change them.</Text>
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        <TouchableOpacity accessibilityRole="button" disabled={busy} style={styles.primary} onPress={finish}>{busy?<ActivityIndicator color={colors.ink}/>:<Text style={styles.primaryText}>Continue to Sign In</Text>}</TouchableOpacity>
      </View>
    </ScrollView>
  </View>;
}
