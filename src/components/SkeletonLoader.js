import React, { useEffect, useRef } from 'react';
import { Animated, View, StyleSheet } from 'react-native';

export function SkeletonBox({ width, height, borderRadius = 8, style }) {
  const opacity = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.7, duration: 800, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.3, duration: 800, useNativeDriver: true }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, []);

  return (
    <Animated.View
      style={[
        { width, height, borderRadius, backgroundColor: 'rgba(255,255,255,0.12)', opacity },
        style,
      ]}
    />
  );
}

export function BookingRowSkeleton() {
  return (
    <View style={skeletonStyles.row}>
      <SkeletonBox width={56} height={56} borderRadius={8} />
      <View style={{ flex: 1, gap: 8, paddingLeft: 14 }}>
        <SkeletonBox width="70%" height={14} />
        <SkeletonBox width="45%" height={11} />
        <SkeletonBox width="30%" height={11} />
      </View>
      <SkeletonBox width={48} height={20} borderRadius={10} />
    </View>
  );
}

export function ClientRowSkeleton() {
  return (
    <View style={skeletonStyles.row}>
      <SkeletonBox width={36} height={36} borderRadius={18} />
      <View style={{ flex: 1, gap: 8, paddingLeft: 10 }}>
        <SkeletonBox width="50%" height={14} />
        <SkeletonBox width="35%" height={11} />
      </View>
      <SkeletonBox width={80} height={11} />
      <SkeletonBox width={60} height={11} />
    </View>
  );
}

const skeletonStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.04)',
  },
});
