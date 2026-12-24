import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  StatusBar,
} from 'react-native';
import { Stack } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Leaf,
  Clock,
  MapPin,
  Check,
  PackageOpen,
  Hourglass,
  PackageCheck,
  CheckCircle2,
  XCircle,
  Bookmark,
  FileSearch2,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/colors';
import { brandGradient, mobileSpacing, mobileType } from '@/constants/auth-theme';
import { useAuth } from '@/contexts/AuthContext';
import BackButton from '@/components/BackButton';

const API_BASE_URL = (process.env.EXPO_PUBLIC_API_URL || 'http://172.26.40.30:5000').replace(/\/$/, '');

const PLACEHOLDER_IMAGE = 'https://images.unsplash.com/photo-1532996122724-e3c354a0b15b?w=600';

type TabType = 'pending' | 'approved';

const getStatusMeta = (status: string) => {
  switch (status) {
    case 'available':
      return { bg: '#FFF8E1', text: '#F57F17', label: 'Chờ duyệt', icon: <Hourglass size={12} color="#F57F17" strokeWidth={2.5} /> };
    case 'approved':
      return { bg: '#E3F2FD', text: '#1565C0', label: 'Đã duyệt', icon: <PackageCheck size={13} color="#1565C0" strokeWidth={2.5} /> };
    case 'pending_confirmation':
      return {
        bg: '#FFF3E0',
        text: '#E65100',
        label: 'Chờ xác nhận',
        icon: <FileSearch2 size={13} color="#E65100" strokeWidth={2.5} />
      };
    case 'pending':
      return { bg: '#E8F5E9', text: '#94A3B8', label: 'Đang thu gom', icon: <Clock size={13} color="#94A3B8" strokeWidth={2.5} /> };
    case 'completed':
      return { bg: '#E8F5E9', text: '#2E7D32', label: 'Thu gom xong', icon: <CheckCircle2 size={13} color={Colors.primary} strokeWidth={2.5} /> };
    case 'rejected':
      return { bg: '#FFEBEE', text: '#C62828', label: 'Từ chối', icon: <XCircle size={13} color="#C62828" strokeWidth={2.5} /> };
    default:
      return { bg: '#F1F5F9', text: '#475569', label: status, icon: <Bookmark size={13} color="#475569" strokeWidth={2.5} /> };
  }
};

export default function MyListingsScreen() {
  const insets = useSafeAreaInsets();
  const { getAuthToken } = useAuth();

  const [activeTab, setActiveTab] = useState<TabType>('pending');
  const [listings, setListings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // fetch danh sách bài rác của tôi
  const fetchListings = useCallback(async () => {
    try {
      const token = await getAuthToken();
      if (!token) return;
      const res = await fetch(`${API_BASE_URL}/api/listings/user/my-listings`, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });
      const data = await res.json();
      const arr = Array.isArray(data) ? data : data.listings || [];
      setListings(arr);
    } catch (e) {
      console.error('Lỗi tải bài rác:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [getAuthToken]);

  useEffect(() => {
    const timeout = setTimeout(() => { void fetchListings(); }, 0);
    return () => clearTimeout(timeout);
  }, [fetchListings]);

  const handleRefresh = () => {
    setRefreshing(true);
    fetchListings();
  };

  const filtered = listings.filter(l =>
    activeTab === 'pending' ? l.status === 'available' : l.status !== 'available'
  );

  const pendingCount = listings.filter(l => l.status === 'available').length;
  const approvedCount = listings.filter(l => l.status !== 'available').length;

  const renderItem = ({ item, index }: { item: any; index: number }) => {
    const id = item.id || item._id || `listing-${index}`;
    const shortId = id.substring(id.length - 6).toUpperCase();
    const s = getStatusMeta(item.status);
    const imgUri = item.imageUrl || PLACEHOLDER_IMAGE;

    const itemNames = (item.items || [])
      .map((wi: any) => `${wi.wasteTypeName} (${wi.quantity}kg)`)
      .join(', ');

    return (
      <View style={styles.card}>
        <View style={styles.imageWrap}>
          <Image
            source={{ uri: imgUri }}
            style={styles.cardImage}
            contentFit="cover"
            transition={300}
          />
        </View>

        <View style={styles.cardBody}>
          <View style={styles.cardTopRow}>
            <View>
              <Text style={styles.cardIdLabel}>Mã bài đăng</Text>
              <Text style={styles.cardIdValue}>#{shortId}</Text>
            </View>
            <View style={[styles.statusBadge, { backgroundColor: s.bg }]}>
              {s.icon}
              <Text style={[styles.statusBadgeText, { color: s.text }]}>
                {s.label}
              </Text>
            </View>
          </View>

          <View style={styles.itemsRow}>
            <Leaf size={14} color={Colors.primary} style={{ marginTop: 2 }} />
            <Text style={styles.itemsText} numberOfLines={2}>{itemNames || 'Không có vật phẩm'}</Text>
          </View>

          <View style={styles.statsStrip}>
            <View style={styles.statsCell}>
              <Text style={styles.statsCellLabel}>Khối lượng</Text>
              <Text style={styles.statsCellValue}>{item.totalWeight} kg</Text>
            </View>
            <View style={styles.statsDiv} />
            <View style={styles.statsCell}>
              <Text style={styles.statsCellLabel}>Thành tiền</Text>
              <Text style={[styles.statsCellValue, { color: Colors.primary }]}>
                {new Intl.NumberFormat('vi-VN').format(item.totalPrice)}đ
              </Text>
            </View>
            <View style={styles.statsDiv} />
            <View style={styles.statsCell}>
              <Text style={styles.statsCellLabel}>Điểm thưởng</Text>
              <Text style={[styles.statsCellValue, { color: '#1565C0' }]}>+{item.greenPoints || 0}</Text>
            </View>
          </View>

          <View style={styles.cardFooter}>
            {item.pickupTime && (
              <View style={styles.footerRow}>
                <Clock size={12} color={Colors.textSecondary} />
                <Text style={styles.footerText} numberOfLines={1}>
                  Hẹn thu gom:{' '}
                  <Text style={styles.footerBold}>{item.pickupTime}</Text>
                </Text>
              </View>
            )}
            {item.address && (
              <View style={styles.footerRow}>
                <MapPin size={12} color={Colors.textSecondary} />
                <Text style={styles.footerText} numberOfLines={1}>{item.address}</Text>
              </View>
            )}

          </View>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar barStyle="light-content" />

      <LinearGradient
        colors={brandGradient}
        style={{ paddingTop: insets.top }}
      >
        <View style={styles.headerRow}>
          <BackButton size={28} />
          <Text accessibilityRole="header" style={styles.headerTitle}>Bài rác của tôi</Text>
          <View style={styles.headerSpacer} />
        </View>
      </LinearGradient>

      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tabItem, activeTab === 'pending' && styles.tabItemActive]}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'pending' }}
          onPress={() => setActiveTab('pending')}
        >
          <Clock size={14} color={activeTab === 'pending' ? '#2E7D32' : '#94A3B8'} />
          <Text style={[styles.tabText, activeTab === 'pending' && styles.tabTextActive]}>
            Chờ duyệt
          </Text>
          <View style={[styles.tabBadge, activeTab === 'pending' && styles.tabBadgeActive]}>
            <Text style={[styles.tabBadgeText, activeTab === 'pending' && styles.tabBadgeTextActive]}>
              {pendingCount}
            </Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabItem, activeTab === 'approved' && styles.tabItemActive]}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'approved' }}
          onPress={() => setActiveTab('approved')}
        >
          <Check size={14} color={activeTab === 'approved' ? '#2E7D32' : '#94A3B8'} />
          <Text style={[styles.tabText, activeTab === 'approved' && styles.tabTextActive]}>
            Đã xử lý
          </Text>
          <View style={[styles.tabBadge, activeTab === 'approved' && styles.tabBadgeActive]}>
            <Text style={[styles.tabBadgeText, activeTab === 'approved' && styles.tabBadgeTextActive]}>
              {approvedCount}
            </Text>
          </View>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={styles.loadingText}>Đang tải bài rác...</Text>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item, i) => item.id || item._id || `listing-${i}`}
          renderItem={renderItem}
          contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + lg }]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={Colors.primary} />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <View style={styles.emptyIconWrap}>
                <PackageOpen size={40} color={Colors.primary} />
              </View>
              <Text style={styles.emptyTitle}>Chưa có bài đăng nào</Text>
              <Text style={styles.emptySubtitle}>
                Các bài đăng trong mục này sẽ hiển thị ở đây.
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const { xs, sm, md, page, lg } = mobileSpacing;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  headerRow: { minHeight: 50, flexDirection: 'row', alignItems: 'center', paddingHorizontal: xs },
  headerTitle: { ...mobileType.navigation, flex: 1, textAlign: 'center', color: Colors.white },
  headerSpacer: { width: 44 },

  tabBar: {
    flexDirection: 'row',
    backgroundColor: Colors.card,
    paddingHorizontal: page,
    paddingVertical: sm,
    gap: sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
  },
  tabItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: xs,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: Colors.background,
  },
  tabItemActive: { backgroundColor: '#E8F5E9' },
  tabText: { fontSize: 13, fontWeight: '700', color: Colors.textSecondary },
  tabTextActive: { color: Colors.primary },
  tabBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  tabBadgeActive: { backgroundColor: '#A5D6A7' },
  tabBadgeText: { fontSize: 11, fontWeight: '700', color: Colors.textSecondary },
  tabBadgeTextActive: { color: Colors.primaryDark },

  loadingBox: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  loadingText: { fontSize: 13, color: '#78909C', fontWeight: '500' },
  emptyBox: { alignItems: 'center', justifyContent: 'center', paddingVertical: 80, paddingHorizontal: 32 },
  emptyIconWrap: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#E8F5E9',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: Colors.textSecondary, marginBottom: 6 },
  emptySubtitle: { fontSize: 13, color: Colors.textSecondary, textAlign: 'center', lineHeight: 20 },

  // List
  listContent: { paddingHorizontal: page, paddingTop: md, gap: md },

  // Card
  card: {
    backgroundColor: '#fff',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.07,
    shadowRadius: 10,
  },
  imageWrap: { position: 'relative', height: 160 },
  cardImage: { width: '100%', height: '100%' },

  cardBody: { padding: md, gap: sm },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardIdLabel: { fontSize: 12, fontWeight: '600', color: Colors.textSecondary },
  cardIdValue: { fontSize: 15, fontWeight: '800', color: Colors.text, marginTop: 1 },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12
  },
  statusBadgeText: { fontSize: 12, fontWeight: '800', marginLeft: 1 },

  itemsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: Colors.background,
    borderRadius: 12,
    padding: 10,
  },
  itemsText: { ...mobileType.body, flex: 1, fontWeight: '600', color: Colors.text },

  statsStrip: {
    flexDirection: 'row',
    backgroundColor: '#F0FDF4',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#DCFCE7',
  },
  statsCell: { flex: 1, alignItems: 'center', paddingVertical: 8, paddingHorizontal: 4, gap: 2 },
  statsDiv: { width: 1, backgroundColor: '#BBF7D0' },
  statsCellLabel: { fontSize: 12, color: Colors.textSecondary, fontWeight: '600' },
  statsCellValue: { fontSize: 14, fontWeight: '800', color: Colors.text },

  cardFooter: { gap: 6, paddingTop: 10, borderTopWidth: 1, borderTopColor: Colors.border },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  footerText: { fontSize: 12, color: '#64748B', flex: 1 },
  footerBold: { fontWeight: '700', color: Colors.textSecondary },
});
