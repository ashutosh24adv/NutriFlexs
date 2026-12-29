/**
 * Food category & keyword icon mapping using NutriBooth light-theme pastel tints.
 * Pure TypeScript (no React Native imports) so it is Node-unit-testable.
 */

export interface FoodIconStyle {
  emoji: string;
  bg: string;
  border: string;
  accent: string;
}

// Warm editorial pastel tints derived from NutriBooth colors.* tokens
const TINTS = {
  sage: { bg: '#EFF5EA', border: '#D7E5CC', accent: '#174A33' },
  mint: { bg: '#E8F3DE', border: '#CCE0BC', accent: '#174A33' },
  gold: { bg: '#FDF6E4', border: '#F0DFB0', accent: '#866213' },
  amber: { bg: '#FEF3C7', border: '#F5DA8A', accent: '#98420A' },
  peach: { bg: '#FFF1E6', border: '#F5D0B5', accent: '#C2410C' },
  sky: { bg: '#E0F2FE', border: '#BAE6FD', accent: '#036191' },
  rose: { bg: '#FEF2F2', border: '#F5CECE', accent: '#BB1E29' },
  cream: { bg: '#F6F9F3', border: '#E1E8DC', accent: '#526653' },
} as const;

const KEYWORD_ICONS: ReadonlyArray<{ keywords: readonly string[]; emoji: string; tint: keyof typeof TINTS }> = [
  { keywords: ['chai', 'tea', 'coffee', 'espresso', 'latte'], emoji: '☕', tint: 'gold' },
  { keywords: ['lassi', 'buttermilk', 'chaas', 'milk', 'doodh', 'shake', 'smoothie'], emoji: '🥛', tint: 'sky' },
  { keywords: ['frooti', 'maaza', 'juice', 'soda', 'thums up', 'sprite', 'gatorade', 'monster', 'drink'], emoji: '🥤', tint: 'sky' },
  { keywords: ['water', 'paani', 'coconut water'], emoji: '💧', tint: 'sky' },
  { keywords: ['dal makhani', 'dal', 'daal', 'sambar', 'rasam', 'kadhi', 'rajma', 'chole', 'chana', 'lobia', 'usal'], emoji: '🍲', tint: 'amber' },
  { keywords: ['khichdi', 'dalia', 'porridge', 'pongal'], emoji: '🥣', tint: 'gold' },
  { keywords: ['biryani', 'pulao', 'rice', 'chawal', 'bhaat', 'sadam', 'quinoa', 'murmura'], emoji: '🍚', tint: 'cream' },
  { keywords: ['roti', 'phulka', 'chapati', 'paratha', 'parantha', 'naan', 'thepla', 'bhakri', 'bhatura', 'puri', 'poori'], emoji: '🫓', tint: 'gold' },
  { keywords: ['bread', 'pav', 'toast', 'bun', 'sandwich'], emoji: '🍞', tint: 'gold' },
  { keywords: ['dosa', 'uttapam', 'chilla', 'cheela', 'crepe'], emoji: '🥞', tint: 'gold' },
  { keywords: ['idli', 'dhokla', 'khaman'], emoji: '⚪', tint: 'cream' },
  { keywords: ['vada', 'samosa', 'pakora', 'pav bhaji', 'pani puri', 'gol gappa'], emoji: '🥟', tint: 'amber' },
  { keywords: ['poha', 'upma'], emoji: '🥗', tint: 'gold' },
  { keywords: ['egg', 'anda', 'omelette', 'bhurji'], emoji: '🥚', tint: 'gold' },
  { keywords: ['chicken', 'murgh', 'murgi', 'tikka', 'tandoori', 'keema'], emoji: '🍗', tint: 'peach' },
  { keywords: ['mutton', 'lamb', 'rogan josh'], emoji: '🍖', tint: 'rose' },
  { keywords: ['fish', 'rohu', 'salmon', 'tuna', 'prawn', 'shrimp', 'pomfret', 'surmai'], emoji: '🐟', tint: 'sky' },
  { keywords: ['paneer', 'tofu', 'soya', 'cheese'], emoji: '🧀', tint: 'cream' },
  { keywords: ['dahi', 'curd', 'yogurt', 'raita', 'hung curd', 'chakka'], emoji: '🥣', tint: 'cream' },
  { keywords: ['ghee', 'butter', 'oil', 'makkhan'], emoji: '🧈', tint: 'amber' },
  { keywords: ['peanut butter', 'almond butter'], emoji: '🥜', tint: 'amber' },
  { keywords: ['whey', 'protein powder', 'isolate', 'gainer', 'bcaa', 'sattu'], emoji: '🥤', tint: 'sage' },
  { keywords: ['oats', 'oatmeal', 'muesli', 'chocos', 'special k', 'cereal'], emoji: '🥣', tint: 'gold' },
  { keywords: ['apple', 'seb'], emoji: '🍎', tint: 'rose' },
  { keywords: ['banana', 'kela'], emoji: '🍌', tint: 'gold' },
  { keywords: ['mango', 'aam'], emoji: '🥭', tint: 'amber' },
  { keywords: ['orange', 'mosambi', 'sweet lime'], emoji: '🍊', tint: 'peach' },
  { keywords: ['guava', 'amrood', 'papaya', 'pomegranate', 'anaar'], emoji: '🍈', tint: 'mint' },
  { keywords: ['almond', 'badam', 'walnut', 'akhrot', 'cashew', 'kaju', 'pista', 'seed', 'chia', 'flax', 'alsi', 'magaz'], emoji: '🌰', tint: 'gold' },
  { keywords: ['date', 'khajoor'], emoji: '🌴', tint: 'amber' },
  { keywords: ['palak', 'saag', 'spinach', 'methi', 'bhindi', 'lauki', 'tinda', 'karela', 'torai', 'turai', 'cabbage', 'beans', 'poriyal', 'salad', 'sprouted'], emoji: '🥬', tint: 'mint' },
  { keywords: ['aloo', 'potato', 'shakarkandi', 'gobi', 'baingan', 'matar', 'sabzi', 'subzi', 'curry', 'bharta', 'mushroom', 'shukto'], emoji: '🥘', tint: 'sage' },
  { keywords: ['ladoo', 'gulab jamun', 'rasgulla', 'halwa', 'kheer', 'rasmalai', 'kaju katli', 'sandesh', 'chocolate', 'bar', 'snickers', '5 star'], emoji: '🍮', tint: 'peach' },
  { keywords: ['biscuit', 'chips', 'doritos', 'pringles', 'bhujia', 'sev', 'bingo', 'noodles', 'ramen', 'wai wai'], emoji: '🥨', tint: 'amber' },
];

const CATEGORY_ICONS: Record<string, { emoji: string; tint: keyof typeof TINTS }> = {
  OATS_CEREALS: { emoji: '🥣', tint: 'gold' },
  FITNESS_PROTEIN: { emoji: '💪', tint: 'sage' },
  PEANUT_BUTTER: { emoji: '🥜', tint: 'amber' },
  FRUITS_SEEDS: { emoji: '🍎', tint: 'mint' },
  BREADS: { emoji: '🫓', tint: 'gold' },
  DALS_LEGUMES: { emoji: '🍲', tint: 'amber' },
  RICE: { emoji: '🍚', tint: 'cream' },
  SABZI: { emoji: '🥘', tint: 'sage' },
  SOUTH_INDIAN: { emoji: '🥞', tint: 'gold' },
  SNACKS: { emoji: '🥨', tint: 'amber' },
  DAIRY: { emoji: '🥛', tint: 'sky' },
  BEVERAGES: { emoji: '🥤', tint: 'sky' },
  SWEETS: { emoji: '🍮', tint: 'peach' },
};

export function getFoodIconStyle(name?: string | null, category?: string | null): FoodIconStyle {
  const lower = (name || '').toLowerCase();
  if (lower) {
    for (const entry of KEYWORD_ICONS) {
      if (entry.keywords.some((kw) => lower.includes(kw))) {
        const tint = TINTS[entry.tint];
        return { emoji: entry.emoji, ...tint };
      }
    }
  }

  const cat = (category || '').toUpperCase();
  if (cat && CATEGORY_ICONS[cat]) {
    const entry = CATEGORY_ICONS[cat];
    const tint = TINTS[entry.tint];
    return { emoji: entry.emoji, ...tint };
  }

  return { emoji: '🍽️', ...TINTS.cream };
}

export function getFoodEmoji(name?: string | null, category?: string | null): string {
  return getFoodIconStyle(name, category).emoji;
}
