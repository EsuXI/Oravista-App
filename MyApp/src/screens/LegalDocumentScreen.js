import React from 'react';
import {View,Text,StyleSheet,ScrollView,TouchableOpacity,Linking,Alert} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {Ionicons} from '@expo/vector-icons';
import ScreenHeader from '../components/ScreenHeader';
import ScreenBackground from '../components/ScreenBackground';
import {colors} from '../theme/colors';
import {fonts} from '../theme/fonts';
import policies from '../data/registrationPolicies.json';

export default function LegalDocumentScreen({navigation,route}) {
  const insets=useSafeAreaInsets();
  const kind=route?.params?.document === 'terms' ? 'terms' : 'privacy';
  const document=policies.documents[kind];
  const openContact=async url=>{
    try {await Linking.openURL(url);}
    catch {Alert.alert('Could not open the clinic page','Please try again or contact your clinic branch directly.');}
  };
  return <View style={styles.container}>
    <ScreenBackground />
    <ScreenHeader title={document.title} showBack />
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.content,{paddingBottom:insets.bottom+24}]}>
      <View style={styles.introduction}>
        <View style={styles.icon}><Ionicons name={kind==='terms'?'document-text-outline':'shield-checkmark-outline'} size={28} color={colors.accent}/></View>
        <Text style={styles.clinic}>KING EPRES DENTAL CLINIC</Text>
        <Text style={styles.date}>Updated {document.updated}</Text>
        <Text style={styles.paragraph}>{document.introduction}</Text>
      </View>
      {document.sections.map(section=><View key={section.heading} style={styles.section}>
        <Text accessibilityRole="header" style={styles.heading}>{section.heading}</Text>
        {section.paragraphs.map((paragraph,index)=><Text key={index} style={styles.paragraph}>{paragraph}</Text>)}
      </View>)}
      {kind==='privacy' && <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.heading}>Clinic contacts</Text>
        {policies.contacts.map(contact=><TouchableOpacity key={contact.url} accessibilityRole="link" accessibilityLabel={`Contact ${contact.label}`} onPress={()=>openContact(contact.url)} style={styles.contact}>
          <Ionicons name="chatbubble-outline" size={19} color={colors.accent}/>
          <Text style={styles.contactText}>{contact.label}</Text>
          <Ionicons name="open-outline" size={18} color={colors.accent}/>
        </TouchableOpacity>)}
      </View>}
      <TouchableOpacity accessibilityRole="button" onPress={()=>navigation.goBack()} style={styles.done}><Text style={styles.doneText}>Done</Text></TouchableOpacity>
    </ScrollView>
  </View>;
}

const styles=StyleSheet.create({
  container:{flex:1,backgroundColor:colors.canvas},
  content:{padding:20,maxWidth:680,width:'100%',alignSelf:'center'},
  introduction:{backgroundColor:colors.surface,borderRadius:18,padding:20,borderWidth:1,borderColor:colors.border,marginBottom:14},
  icon:{backgroundColor:colors.aquaSoft,alignSelf:'flex-start',borderRadius:14,padding:12,marginBottom:14},
  clinic:{fontFamily:fonts.semiBold,fontSize:10,letterSpacing:0.7,color:colors.accent,marginBottom:6},
  date:{fontFamily:fonts.regular,fontSize:12,color:colors.muted,marginBottom:12},
  section:{backgroundColor:colors.surface,borderWidth:1,borderColor:colors.border,borderRadius:16,padding:18,marginBottom:12},
  heading:{fontFamily:fonts.semiBold,fontSize:16,lineHeight:24,color:colors.ink,marginBottom:10},
  paragraph:{fontFamily:fonts.regular,fontSize:14,lineHeight:23,color:colors.muted,marginBottom:10},
  contact:{flexDirection:'row',alignItems:'center',gap:12,backgroundColor:colors.input,borderRadius:12,padding:14,minHeight:50,marginTop:8},
  contactText:{flex:1,fontFamily:fonts.medium,color:colors.accent,fontSize:14},
  done:{backgroundColor:colors.primary,borderRadius:14,minHeight:52,padding:14,alignItems:'center',justifyContent:'center',marginTop:4},
  doneText:{fontFamily:fonts.bold,color:colors.ink,fontSize:15},
});
