import React, { useEffect, useRef } from 'react';
import { NavigationContainer, useNavigation, createNavigationContainerRef } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Text, View, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../config/supabase';

import SplashScreen from '../screens/SplashScreen';
import ResetPasswordScreen from '../screens/ResetPasswordScreen';
import LoginScreen from '../screens/LoginScreen';
import RegisterScreen from '../screens/RegisterScreen';
import WelcomeScreen from '../screens/WelcomeScreen';
import HomeScreen from '../screens/HomeScreen';
import BookingScreen from '../screens/BookingScreen';
import PeriodicBookingScreen from '../screens/PeriodicBookingScreen';
import ProfileScreen from '../screens/ProfileScreen';
import ContactsScreen from '../screens/ContactsScreen';
import AdminShell from '../screens/AdminShell';
import { useApp } from '../context/AppContext';

const Stack = createStackNavigator();
const Tab = createBottomTabNavigator();
const navigationRef = createNavigationContainerRef();

function TabIcon({ icon, focused }) {
  return (
    <View style={{ alignItems: 'center', justifyContent: 'center', marginTop: 2 }}>
      <Text style={{ fontSize: 22, opacity: focused ? 1 : 0.4, lineHeight: 26 }}>{icon}</Text>
    </View>
  );
}

// Quando isLoggedIn diventa false, questo hook naviga automaticamente a Login
// senza dipendere da Alert o da navigation annidati nei componenti figli.
function useLogoutRedirect() {
  const { isLoggedIn, loading } = useApp();
  const navigation = useNavigation();
  useEffect(() => {
    if (!loading && !isLoggedIn) {
      navigation.replace('Login');
    }
  }, [isLoggedIn, loading]);
}

function MainTabs() {
  useLogoutRedirect();
  const { isLoggedIn, fetchBookings } = useApp();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (isLoggedIn) fetchBookings();
  }, [isLoggedIn]);
  const webExtraBottom = Platform.OS === 'web' ? 14 : 0;
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: '#0A0A0A',
          borderTopColor: 'rgba(201,168,76,0.2)',
          borderTopWidth: 1,
          height: 72 + insets.bottom + webExtraBottom,
          paddingBottom: insets.bottom + 10 + webExtraBottom,
          paddingTop: 8,
        },
        tabBarActiveTintColor: '#C9A84C',
        tabBarInactiveTintColor: 'rgba(255,255,255,0.45)',
        tabBarLabelStyle: { fontSize: 11, fontWeight: '700', marginTop: 2 },
        tabBarItemStyle: { paddingVertical: 2 },
      }}
    >
      <Tab.Screen
        name="Home"
        component={HomeScreen}
        options={{
          tabBarLabel: 'Home',
          tabBarIcon: ({ focused }) => <TabIcon icon="🏠" focused={focused} />,
        }}
      />
      <Tab.Screen
        name="Booking"
        component={BookingScreen}
        options={{
          tabBarLabel: 'Prenota',
          tabBarIcon: ({ focused }) => <TabIcon icon="📅" focused={focused} />,
        }}
      />
      <Tab.Screen
        name="PeriodicBooking"
        component={PeriodicBookingScreen}
        options={{
          tabBarLabel: 'Periodica',
          tabBarIcon: ({ focused }) => <TabIcon icon="🔄" focused={focused} />,
        }}
      />
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{
          tabBarLabel: 'Prenotazioni',
          tabBarIcon: ({ focused }) => <TabIcon icon="📋" focused={focused} />,
        }}
      />
      <Tab.Screen
        name="Contacts"
        component={ContactsScreen}
        options={{
          tabBarLabel: 'Info App',
          tabBarIcon: ({ focused }) => <TabIcon icon="ℹ️" focused={focused} />,
        }}
      />
    </Tab.Navigator>
  );
}

function AdminTabs() {
  useLogoutRedirect();
  const { isLoggedIn, fetchBookings } = useApp();
  useEffect(() => {
    if (isLoggedIn) fetchBookings();
  }, [isLoggedIn]);
  return <AdminShell />;
}

export default function AppNavigator() {
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        const tryNavigate = () => {
          if (navigationRef.isReady()) {
            navigationRef.navigate('ResetPassword');
          } else {
            setTimeout(tryNavigate, 150);
          }
        };
        tryNavigate();
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  return (
    <NavigationContainer ref={navigationRef}>
      <Stack.Navigator
        initialRouteName="Splash"
        screenOptions={{ headerShown: false }}
      >
        <Stack.Screen name="Splash" component={SplashScreen} />
        <Stack.Screen name="ResetPassword" component={ResetPasswordScreen} />
        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen name="Register" component={RegisterScreen} />
        <Stack.Screen name="Welcome" component={WelcomeScreen} />
        <Stack.Screen name="MainTabs" component={MainTabs} />
        <Stack.Screen name="AdminTabs" component={AdminTabs} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
