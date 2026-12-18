import { useEffect } from 'react';
import { useRouter } from 'expo-router';

/**
 * Deduplicated checkout route: delegates cleanly to /cart so checkout state
 * and payment handling live in a single canonical screen.
 */
export default function CheckoutScreen() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/cart');
  }, [router]);

  return null;
}
