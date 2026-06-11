import React, { useEffect, useRef } from 'react';
import { NavigationContainer, useNavigation, createNavigationContainerRef } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Text, View, Platform, TouchableOpacity, StyleSheet } from 'react-native';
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
import DownloadAppScreen from '../screens/DownloadAppScreen';
import AdminShell from '../screens/AdminShell';
import { useApp } from '../context/AppContext';

const Stack = createStackNavigator();
const Tab = createBottomTabNavigator();
const navigationRef = createNavigationContainerRef();

const MAIN_TABS = [
  { name: 'Home',            icon: '🏠', label: 'Home' },
  { name: 'Booking',         icon: '📅', label: 'Prenota' },
  { name: 'PeriodicBooking', icon: '🔄', label: 'Periodica' },
  { name: 'Profile',         icon: '📋', label: 'Le Mie' },
  { name: 'Contacts',        icon: 'ℹ️',  label: 'Info' },
  { name: 'DownloadApp',     icon: '📲', label: 'Scarica app' },
];

// Custom tab bar — immune al font-scale del sistema operativo
function CustomTabBar({ state, navigation }) {
  const insets = useSafeAreaInsets();
  const webExtra = Platform.OS === 'web' ? 14 : 0;

  return (
    <View style={[
      tabStyles.bar,
      { paddingBottom: Math.max(insets.bottom, 4) + webExtra },
    ]}>
      {state.routes.map((route, index) => {
        const tab = MAIN_TABS.find(t => t.name === route.name);
        if (!tab) return null;
        const focused = state.index === index;
        const color = focused ? '#C9A84C' : 'rgba(255,255,255,0.45)';

        return (
          <TouchableOpacity
            key={route.key}
            onPress={() => {
              const event = navigation.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!focused && !event.defaultPrevented) {
                navigation.navigate(route.name);
              }
            }}
            onLongPress={() => {
              navigation.emit({ type: 'tabLongPress', target: route.key });
            }}
            style={tabStyles.item}
            accessibilityRole="button"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={tab.label}
          >
            <Text
              allowFontScaling={false}
              style={[tabStyles.icon, { opacity: focused ? 1 : 0.4 }]}
            >
              {tab.icon}
            </Text>
            <Text
              allowFontScaling={false}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
              style={[tabStyles.label, { color }]}
            >
              {tab.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const tabStyles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: '#0A0A0A',
    borderTopWidth: 1,
    borderTopColor: 'rgba(201,168,76,0.2)',
    paddingTop: 8,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 2,
    paddingVertical: 4,
  },
  icon: {
    fontSize: 24,
    lineHeight: 28,
    textAlign: 'center',
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    marginTop: 3,
    textAlign: 'center',
    letterSpacing: 0.1,
  },
});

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

  useEffect(() => {
    if (isLoggedIn) fetchBookings();
  }, [isLoggedIn]);

  return (
    <Tab.Navigator
      tabBar={props => <CustomTabBar {...props} />}
      screenOptions={{ headerShown: false }}
    >
      <Tab.Screen name="Home"            component={HomeScreen} />
      <Tab.Screen name="Booking"         component={BookingScreen} />
      <Tab.Screen name="PeriodicBooking" component={PeriodicBookingScreen} />
      <Tab.Screen name="Profile"         component={ProfileScreen} />
      <Tab.Screen name="Contacts"        component={ContactsScreen} />
      <Tab.Screen name="DownloadApp"     component={DownloadAppScreen} />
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
        <Stack.Screen name="Splash"       component={SplashScreen} />
        <Stack.Screen name="ResetPassword" component={ResetPasswordScreen} />
        <Stack.Screen name="Login"        component={LoginScreen} />
        <Stack.Screen name="Register"     component={RegisterScreen} />
        <Stack.Screen name="Welcome"      component={WelcomeScreen} />
        <Stack.Screen name="MainTabs"     component={MainTabs} />
        <Stack.Screen name="AdminTabs"    component={AdminTabs} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
