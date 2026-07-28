import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  getOfferings,
  purchase,
  restorePurchases,
  storeStatus,
  StoreProduct,
} from '../iap/purchases';
import { ProductId } from '../iap/products';
import { useAudienceStore } from '../audience/audienceStore';
import { useEntitlements } from '../state/entitlements';
import { ParentalGate } from './ParentalGate';

interface StoreScreenProps {
  onClose: () => void;
}

/** Banner text per store mode, or null when live and nothing needs saying. */
function devNoticeFor(status: ReturnType<typeof storeStatus>): string | null {
  if (status === 'live') return null;
  if (status === 'error') {
    return 'KUNCI TOKO BERMASALAH — pembelian disimulasikan. Lihat log [iap].';
  }
  return 'MODE SIMULASI — pembelian tidak menagih uang.';
}

/**
 * The shop.
 *
 * Every buy in child mode passes a parental gate first; in adult mode it goes
 * straight through. Owned products show as owned and cannot be bought again —
 * they are permanent unlocks, not consumables.
 */
export function StoreScreen({ onClose }: StoreScreenProps) {
  const isChild = useAudienceStore((state) => state.isChild());
  // Re-derive offerings whenever entitlements change (a purchase flips "owned").
  const entitlementVersion = useEntitlements(
    (s) => `${s.unlimitedLives}-${s.removedAds}-${s.dailyBoosters}`,
  );

  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [pendingProduct, setPendingProduct] = useState<ProductId | null>(null);
  const [gateSeed, setGateSeed] = useState(0);
  const [message, setMessage] = useState<string | null>(null);

  /*
   * Development-only mode banner.
   *
   * Without it this screen is pixel-identical whether purchases are real or
   * simulated: the same "Rp 49.000" button, the same "Berhasil! Terima kasih."
   * on success, and a restore that reports success without contacting anything.
   * That is fine for players but dangerous for whoever is testing, who has no
   * way to tell a working store from a key that never loaded.
   *
   * Gated on __DEV__ so no end user ever sees it — in a release build a store
   * that failed to configure should not show technical text to a parent.
   */
  const devModeNotice = __DEV__ ? devNoticeFor(storeStatus()) : null;

  const refresh = useCallback(() => {
    getOfferings().then(setProducts).catch(() => setProducts([]));
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh, entitlementVersion]);

  const runPurchase = useCallback(
    async (id: ProductId) => {
      const result = await purchase(id);
      if (result.status === 'ok') setMessage('Berhasil! Terima kasih.');
      else if (result.status === 'error') setMessage(result.message);
      refresh();
    },
    [refresh],
  );

  const handleBuy = useCallback(
    (id: ProductId) => {
      setMessage(null);
      if (isChild) {
        // Gate first; the actual buy runs on pass.
        setPendingProduct(id);
        setGateSeed(Date.now());
      } else {
        void runPurchase(id);
      }
    },
    [isChild, runPurchase],
  );

  const handleGatePass = useCallback(() => {
    const id = pendingProduct;
    setPendingProduct(null);
    if (id) void runPurchase(id);
  }, [pendingProduct, runPurchase]);

  const handleRestore = useCallback(async () => {
    setMessage(null);
    const result = await restorePurchases();
    if (result.status === 'ok') setMessage('Pembelian dipulihkan.');
    else if (result.status === 'error') setMessage(result.message);
    else setMessage('Gagal memulihkan.');
    refresh();
  }, [refresh]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={onClose} style={styles.back} accessibilityRole="button">
          <Text style={styles.backText}>‹ Tutup</Text>
        </Pressable>
        <Text style={styles.title}>Toko</Text>
        <View style={styles.back} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {devModeNotice ? (
          <View style={styles.devNotice}>
            <Text style={styles.devNoticeText}>{devModeNotice}</Text>
          </View>
        ) : null}

        {products.map((p) => (
          <View key={p.id} style={styles.card}>
            <View style={styles.cardText}>
              <Text style={styles.name}>{p.name}</Text>
              <Text style={styles.desc}>{p.description}</Text>
            </View>
            {p.owned ? (
              <View style={[styles.buy, styles.owned]}>
                <Text style={styles.ownedText}>Dimiliki</Text>
              </View>
            ) : (
              <Pressable
                onPress={() => handleBuy(p.id)}
                style={styles.buy}
                accessibilityRole="button"
                // The simulation suffix belongs here too: a screen-reader user
                // must not be told a price that will never be charged.
                accessibilityLabel={
                  devModeNotice
                    ? `Beli ${p.name}, ${p.price} — simulasi, tidak menagih uang`
                    : `Beli ${p.name}, ${p.price}`
                }
              >
                <Text style={styles.buyText}>{p.price}</Text>
              </Pressable>
            )}
          </View>
        ))}

        {message ? <Text style={styles.message}>{message}</Text> : null}

        <Pressable onPress={handleRestore} style={styles.restore} accessibilityRole="button">
          <Text style={styles.restoreText}>Pulihkan Pembelian</Text>
        </Pressable>
      </ScrollView>

      <ParentalGate
        visible={pendingProduct !== null}
        seed={gateSeed}
        onPass={handleGatePass}
        onCancel={() => setPendingProduct(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#2B3A67' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  back: { minWidth: 80, paddingVertical: 8 },
  backText: { color: '#BFD3FF', fontSize: 17, fontWeight: '600' },
  title: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  content: { padding: 18, paddingBottom: 40 },
  // Amber rather than the screen's blue palette: this is scaffolding, and it
  // should look like scaffolding so it is never mistaken for part of the design.
  devNotice: {
    backgroundColor: '#7A5C12',
    borderColor: '#E8B931',
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    marginBottom: 14,
  },
  devNoticeText: {
    color: '#FFE9A8',
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: 0.5,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#3D549B',
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
  },
  cardText: { flex: 1, paddingRight: 12 },
  name: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  desc: { color: '#BFD3FF', fontSize: 13, marginTop: 4, lineHeight: 18 },
  buy: {
    backgroundColor: '#4CAF50',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 16,
    minWidth: 96,
    alignItems: 'center',
  },
  buyText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  owned: { backgroundColor: '#243156' },
  ownedText: { color: '#8FA6DD', fontSize: 14, fontWeight: '700' },
  message: { color: '#B8E6C2', fontSize: 14, textAlign: 'center', marginTop: 8, marginBottom: 8 },
  restore: { alignItems: 'center', marginTop: 16, padding: 12 },
  restoreText: { color: '#BFD3FF', fontSize: 15, fontWeight: '600', textDecorationLine: 'underline' },
});
