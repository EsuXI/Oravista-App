import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenBackground from '../components/ScreenBackground';
import { colors } from '../theme/colors';
import React, { useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  ActivityIndicator,
  Platform,
  Alert
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { fonts } from "../theme/fonts";
import { API_BASE_URL } from '../config/config';
import policies from '../data/registrationPolicies.json';

export default function RegisterScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const submitting = useRef(false);
  const canCreate = !loading && acceptedTerms && privacyConsent;
  const openDocument = document => {
    if (!submitting.current) navigation.navigate('LegalDocument', {document});
  };

  const [errors, setErrors] = useState({});

  // Password rules
  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSpecial = /[^A-Za-z0-9]/.test(password);
  const hasLength = password.length >= 8;

  const isPasswordFocused = password.length > 0;

  const validate = () => {
    let newErrors = {};

    if (!firstName.trim()) newErrors.firstName = "First name is required";
    else if (!/^[\p{L}\p{M} '-]+$/u.test(firstName.trim())) newErrors.firstName = "Use letters, spaces, apostrophes or hyphens";
    else if (firstName.trim().length > 20) newErrors.firstName = "Max 20 characters";

    if (!lastName.trim()) newErrors.lastName = "Last name is required";
    else if (!/^[\p{L}\p{M} '-]+$/u.test(lastName.trim())) newErrors.lastName = "Use letters, spaces, apostrophes or hyphens";
    else if (lastName.trim().length > 20) newErrors.lastName = "Max 20 characters";

    if (!email.trim()) newErrors.email = "Email is required";
    else if (!/^\S+@\S+\.\S+$/.test(email.trim())) newErrors.email = "Invalid email address";

    if (!phone.trim()) newErrors.phone = "Phone number required";
    else if (!/^09[0-9]{9}$/.test(phone)) newErrors.phone = "Enter valid 11-digit mobile number";

    if (!password) newErrors.password = "Password required";
    else if (!(hasLower && hasUpper && hasNumber && hasSpecial && hasLength))
      newErrors.password = "Password does not meet requirements";

    if (!confirmPassword) newErrors.confirmPassword = "Please confirm password";
    else if (confirmPassword !== password)
      newErrors.confirmPassword = "Passwords do not match";

    if (!acceptedTerms) newErrors.terms = 'Please agree to the Terms and Conditions.';
    if (!privacyConsent) newErrors.privacy = 'Please read the Privacy Notice and confirm your consent.';
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleCreateAccount = async () => {
    if (submitting.current || loading || !validate()) return;
    submitting.current = true;
    setLoading(true);

    try {
      // 📦 THE "BUCKET" FOR THE DATABASE
      const userData = {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim().toLowerCase(),
        phone,
        password,
        role: 'patient', // Explicitly set role for database
        branch: 'Main Branch',
        legalAcceptance: {
          termsAccepted: acceptedTerms,
          privacyConsent,
          termsVersion: policies.documents.terms.version,
          privacyVersion: policies.documents.privacy.version,
          source: Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web',
        }
      };

      // 🔹 ACTUAL BACKEND API CALL
      const response = await fetch(`${API_BASE_URL}/api/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(userData)
      });

      const data = await response.json();

      if (!response.ok) {
        // If the server sends an error (like "Email already registered")
        if (data.code === 'LEGAL_VERSION_CHANGED') {
          setAcceptedTerms(false);
          setPrivacyConsent(false);
          setErrors({consent:'The clinic has updated its policies. Update OraVista to review the current versions before registering.'});
        } else {
          setErrors(data.errors && typeof data.errors === 'object' ? data.errors : {general:data.message || 'Registration failed. Please try again.'});
        }
        setLoading(false);
        return;
      }

      // Success!
      Alert.alert(
        "Account Created!",
        "Welcome to OraVista Dental System.",
        [{ text: "Continue to Login", onPress: () => navigation.replace("Login") }]
      );

    } catch (error) {
      console.log("REGISTER ERROR:", error);
      Alert.alert(
        "Connection Error",
        "Could not reach OraVista. Check your internet connection and try again."
      );
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <ScreenBackground />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.flex}>

        {/* 🔵 PREMIUM CURVED HEADER */}
        <View style={[styles.premiumHeader, { paddingTop: insets.top + 20, overflow: "hidden" }]}><ScreenBackground header />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" style={[styles.backBtn, { top: insets.top + 12, minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }]} disabled={loading} onPress={() => {if (!submitting.current) navigation.goBack();}}>
            <Ionicons name="arrow-back" size={24} color={colors.ink} />
          </TouchableOpacity>

          <View style={styles.iconCircle}>
            <Ionicons name="person-add" size={30} color={colors.accent} style={{ marginLeft: 4 }} />
          </View>

          <Text style={styles.title}>Create Account</Text>
          <Text style={styles.subtitle}>Join OraVista to book your appointments</Text>
        </View>

        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={[styles.scrollContent, {paddingBottom:insets.bottom+32}]}>
          <View style={styles.form}>

            <Text style={styles.label}>First Name</Text>
            <Input icon="person-outline" disabled={loading} value={firstName} setValue={setFirstName} placeholder="Enter your first name" max={50} />
            {errors.firstName && <Error text={errors.firstName} />}

            <Text style={styles.label}>Last Name</Text>
            <Input icon="person-outline" disabled={loading} value={lastName} setValue={setLastName} placeholder="Enter your last name" max={50} />
            {errors.lastName && <Error text={errors.lastName} />}

            <Text style={styles.label}>Email Address</Text>
            <Input icon="mail-outline" disabled={loading} value={email} setValue={setEmail} placeholder="Enter your email" keyboard="email-address" />
            {errors.email && <Error text={errors.email} />}

            <Text style={styles.label}>Phone Number</Text>
            <Input icon="call-outline" disabled={loading} value={phone} setValue={setPhone} placeholder="Enter your phone number" keyboard="phone-pad" max={11} />
            <Text style={styles.phonePurpose}>{policies.phonePurpose}</Text>
            {errors.phone && <Error text={errors.phone} />}

            <Text style={styles.label}>Password</Text>
            <PasswordInput disabled={loading} value={password} setValue={setPassword} show={showPassword} setShow={setShowPassword} placeholder="Create a password" />
            {errors.password && <Error text={errors.password} />}

            {isPasswordFocused && (
              <View style={styles.rulesBox}>
                <Rule label="One lowercase letter" valid={hasLower} />
                <Rule label="One uppercase letter" valid={hasUpper} />
                <Rule label="One number" valid={hasNumber} />
                <Rule label="One special character" valid={hasSpecial} />
                <Rule label="At least 8 characters" valid={hasLength} />
              </View>
            )}

            <Text style={styles.label}>Confirm Password</Text>
            <PasswordInput disabled={loading} value={confirmPassword} setValue={setConfirmPassword} show={showConfirm} setShow={setShowConfirm} placeholder="Confirm your password" />
            {errors.confirmPassword && <Error text={errors.confirmPassword} />}

            <View style={styles.agreements}>
              <View style={styles.agreementRow}>
                <TouchableOpacity accessibilityRole="checkbox" accessibilityLabel="Agree to Terms and Conditions" aria-checked={acceptedTerms} accessibilityState={{checked:acceptedTerms,disabled:loading}} disabled={loading} onPress={() => {setAcceptedTerms(value=>!value);setErrors(current=>({...current,terms:undefined,consent:undefined}));}} style={styles.checkbox}>
                  <Ionicons name={acceptedTerms?'checkbox':'square-outline'} size={25} color={acceptedTerms?colors.accent:colors.muted} />
                </TouchableOpacity>
                <Text style={styles.agreementText}>I agree to the <Text accessibilityRole="link" accessibilityLabel="Read Terms and Conditions" onPress={()=>openDocument('terms')} style={styles.policyLink}>Terms and Conditions</Text>.</Text>
              </View>
              {errors.terms && <Error text={errors.terms} />}
              <View style={styles.agreementRow}>
                <TouchableOpacity accessibilityRole="checkbox" accessibilityLabel="Consent to personal and health information processing" aria-checked={privacyConsent} accessibilityState={{checked:privacyConsent,disabled:loading}} disabled={loading} onPress={() => {setPrivacyConsent(value=>!value);setErrors(current=>({...current,privacy:undefined,consent:undefined}));}} style={styles.checkbox}>
                  <Ionicons name={privacyConsent?'checkbox':'square-outline'} size={25} color={privacyConsent?colors.accent:colors.muted} />
                </TouchableOpacity>
                <Text style={styles.agreementText}>I have read the <Text accessibilityRole="link" accessibilityLabel="Read Privacy Notice" onPress={()=>openDocument('privacy')} style={styles.policyLink}>Privacy Notice</Text> and consent to processing my personal and health information for the purposes described there.</Text>
              </View>
              {errors.privacy && <Error text={errors.privacy} />}
            </View>
            {errors.consent && <Error text={errors.consent} />}
            {errors.general && <Error text={errors.general} />}

            {/* 🔘 PRIMARY ACTION */}
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Create Account" accessibilityState={{disabled:!canCreate,busy:loading}} style={[styles.createBtn,!canCreate && styles.createDisabled]} onPress={handleCreateAccount} disabled={!canCreate}>
              {loading ? <ActivityIndicator color={colors.ink} /> : <Text style={styles.createText}>Create Account</Text>}
            </TouchableOpacity>

            <View style={styles.footerRow}>
              <Text style={styles.footerText}>Already have an account? </Text>
              <TouchableOpacity accessibilityRole="button" disabled={loading} onPress={() => {if (!submitting.current) navigation.navigate("Login");}}>
                <Text style={styles.loginLink}>Login</Text>
              </TouchableOpacity>
            </View>

          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

/* ---------- Reusable Components ---------- */

function Input({ icon, value, setValue, placeholder, keyboard, max, disabled }) {
  return (
    <View style={styles.inputWrapper}>
      <Ionicons name={icon} size={20} color={colors.muted} />
      <TextInput
        placeholder={placeholder}
        accessibilityLabel={placeholder}
        editable={!disabled}
        placeholderTextColor={colors.muted}
        style={styles.input}
        value={value}
        onChangeText={setValue}
        keyboardType={keyboard}
        maxLength={max || undefined}
        autoCapitalize={keyboard === "email-address" ? "none" : "words"}
      />
    </View>
  );
}

function PasswordInput({ value, setValue, show, setShow, placeholder, disabled }) {
  return (
    <View style={styles.inputWrapper}>
      <Ionicons name="lock-closed-outline" size={20} color={colors.muted} />
      <TextInput
        placeholder={placeholder}
        accessibilityLabel={placeholder}
        editable={!disabled}
        placeholderTextColor={colors.muted}
        secureTextEntry={!show}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={128}
        style={styles.input}
        value={value}
        onChangeText={setValue}
      />
      <TouchableOpacity accessibilityLabel="Show or hide password" hitSlop={8} accessibilityRole="button" disabled={disabled} onPress={() => setShow(!show)} style={{ padding: 4 }}>
        <Ionicons name={show ? "eye-off-outline" : "eye-outline"} size={20} color={colors.muted} />
      </TouchableOpacity>
    </View>
  );
}

function Rule({ label, valid }) {
  return (
    <View style={styles.ruleRow}>
      <Ionicons name={valid ? "checkmark-circle" : "ellipse-outline"} size={16} color={valid ? "#059669" : colors.muted} />
      <Text style={[styles.ruleText, valid && { color: "#059669", fontFamily: fonts.medium }]}>{label}</Text>
    </View>
  );
}

function Error({ text }) {
  return <Text style={styles.error}>{text}</Text>;
}

/* ---------- Styles ---------- */

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvas },
  flex: { flex: 1 },

  premiumHeader: {
    backgroundColor: colors.primary,
    paddingTop: 80,
    paddingBottom: 20,
    alignItems: "center",
    borderBottomLeftRadius: 40,
    borderBottomRightRadius: 40,
    elevation: 1,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 10 },
    position: "relative",
  },
  backBtn: {
    position: "absolute",
    top: 50,
    left: 20,
    padding: 8,
    zIndex: 10,
  },
  iconCircle: {
    width: 70,
    height: 70,
    borderRadius: 22,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    elevation: 1,
  },
  title: { color: colors.ink, fontSize: 24, fontFamily: fonts.bold },
  subtitle: { color: colors.muted, fontSize: 13, fontFamily: fonts.medium, marginTop: 6, textAlign: "center", paddingHorizontal: 40 },

  scrollContent: { paddingBottom: 40 , maxWidth: 680, width: '100%', alignSelf: 'center' },
  form: { paddingHorizontal: 16, paddingTop: 20 , maxWidth: 680, width: '100%', alignSelf: 'center' },

  label: { fontSize: 13, fontFamily: fonts.bold, color: colors.ink, marginBottom: 8, marginLeft: 4, marginTop: 16 },
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.input,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    paddingHorizontal: 16,
    height: 56,
  },
  input: { flex: 1, marginLeft: 12, fontFamily: fonts.medium, color: colors.ink, fontSize: 15 },
  error: { color: "#DC2626", fontSize: 12, marginTop: 4, marginLeft: 8, fontFamily: fonts.medium },

  phonePurpose: {fontFamily:fonts.regular,fontSize:12,lineHeight:18,color:colors.muted,marginTop:7,marginHorizontal:4},
  agreements: {backgroundColor:colors.surface,borderColor:colors.border,borderWidth:1,borderRadius:16,padding:12,marginTop:24},
  agreementRow: {flexDirection:'row',alignItems:'flex-start',marginVertical:3},
  checkbox: {width:44,minHeight:44,alignItems:'center',justifyContent:'flex-start',paddingTop:5},
  agreementText: {flex:1,minWidth:0,fontFamily:fonts.regular,fontSize:13,lineHeight:21,color:colors.ink,paddingTop:7,paddingBottom:7},
  policyLink: {fontFamily:fonts.semiBold,color:colors.accent,textDecorationLine:'underline'},
  createDisabled: {opacity:0.5},

  rulesBox: {
    backgroundColor: colors.aquaSoft,
    borderRadius: 16,
    padding: 16,
    marginTop: 12,
    borderWidth: 1,
    borderColor: colors.border
  },
  ruleRow: { flexDirection: "row", alignItems: "center", marginBottom: 6 },
  ruleText: { marginLeft: 8, fontSize: 12, color: colors.muted, fontFamily: fonts.regular },

  createBtn: {
    backgroundColor: colors.primary,
    height: 58,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 32,
    elevation: 1,
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowRadius: 10,
  },
  createText: { color: colors.ink, fontSize: 16, fontFamily: fonts.bold },

  orRow: { flexDirection: "row", alignItems: "center", marginVertical: 16 },
  line: { flex: 1, height: 1, backgroundColor: colors.border },
  or: { marginHorizontal: 14, color: colors.muted, fontFamily: fonts.medium, fontSize: 12 },

  googleBtn: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    height: 58,
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
  },
  googleText: { marginLeft: 10, fontSize: 15, fontFamily: fonts.semiBold, color: colors.ink },

  footerRow: { flexDirection: "row", justifyContent: "center", marginTop: 16 },
  footerText: { color: colors.muted, fontFamily: fonts.medium },
  loginLink: { color: colors.accent, fontFamily: fonts.bold }
});
