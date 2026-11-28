import React, { useEffect, useRef } from "react";
import { onSessionExpired } from "../utils/authFetch";
import { NavigationContainer, DefaultTheme } from "@react-navigation/native";
import { colors } from '../theme/colors';
import { createNativeStackNavigator } from "@react-navigation/native-stack";

import AuthGate from "./AuthGate";
import MainTabNavigator from "./MainTabNavigator";

import LoginScreen from "../screens/LoginScreen";
import RegisterScreen from "../screens/RegisterScreen";
import ForgotPasswordScreen from "../screens/ForgotPasswordScreen";
import ResetPasswordScreen from "../screens/ResetPasswordScreen";
import OtpVerificationScreen from "../screens/OtpVerificationScreen";
import BookingScreen from "../screens/BookingScreen";
import SplashScreen from "../screens/SplashScreen";
import LandingScreen from "../screens/LandingScreen";
import DeleteAccountScreen from "../screens/DeleteAccountScreen";
import AccountDeletedScreen from "../screens/AccountDeletedScreen";

import LegalDocumentScreen from '../screens/LegalDocumentScreen';

const Stack = createNativeStackNavigator();

const linking = {
  prefixes: ['oravista://'],
  config: {
    screens: {
      ResetPassword: 'reset-password',
    },
  },
};

export default function AppNavigator() {
  const navigationRef = useRef(null);
  useEffect(() => onSessionExpired(() => {
    if (navigationRef.current?.isReady()) navigationRef.current.resetRoot({index:0,routes:[{name:'Login'}]});
  }), []);
  return (
    <NavigationContainer ref={navigationRef} linking={linking} theme={{ ...DefaultTheme, colors: { ...DefaultTheme.colors, primary: colors.accent, background: colors.canvas, card: colors.surface, text: colors.ink, border: colors.border } }}>
      <Stack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }} initialRouteName="Splash">

        <Stack.Screen name="Splash" component={SplashScreen} />
        <Stack.Screen name="Landing" component={LandingScreen} />
        <Stack.Screen name="AuthGate" component={AuthGate} />

        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen name="Register" component={RegisterScreen} />
        <Stack.Screen name="LegalDocument" component={LegalDocumentScreen} />
        <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
        <Stack.Screen name="ResetPassword" component={ResetPasswordScreen} />

        <Stack.Screen name="OtpVerification" component={OtpVerificationScreen} />

        <Stack.Screen name="Home" component={MainTabNavigator} />
        <Stack.Screen name="Booking" component={BookingScreen} />
        <Stack.Screen name="DeleteAccount" component={DeleteAccountScreen} options={{gestureEnabled:false}} />
        <Stack.Screen name="AccountDeleted" component={AccountDeletedScreen} options={{gestureEnabled:false}} />

      </Stack.Navigator>
    </NavigationContainer>
  );
}
