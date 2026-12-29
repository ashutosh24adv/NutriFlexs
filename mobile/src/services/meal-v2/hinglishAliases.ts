import type { VariantType } from './types';

/**
 * EN + Hindi (Devanagari) + Hinglish alias dictionary & disambiguation groups.
 * EVERY catalogId in this file has been checked directly against
 * `mobile/src/data/indianFoodCatalog.json` (466 items, zero edits to the JSON).
 *
 * Pure TypeScript (no React Native imports) so it is Node-unit-testable.
 */

export interface AliasEntry {
  /** Normalized lowercase phrase (EN / Hinglish / Devanagari) */
  aliases: readonly string[];
  /** Primary verified ID from indianFoodCatalog.json */
  catalogId: string;
  /** Optional restaurant-variant verified ID if it exists in catalog */
  restaurantCatalogId?: string;
  /** Optional homemade-variant verified ID if it exists in catalog */
  homemadeCatalogId?: string;
  /** Friendly short label */
  label: string;
}

export interface DisambiguationOptionRef {
  catalogId: string;
  label: string;
  subtitle?: string;
  variantHint?: VariantType;
}

export interface DisambiguationGroup {
  triggers: readonly string[];
  prompt: string;
  options: readonly DisambiguationOptionRef[];
}

/**
 * Specific dish aliases — longest phrases are matched first by the parser so
 * e.g. "dal makhani" NEVER merges into "dal tadka", "jeera rice" NEVER merges into "plain rice",
 * and "aloo paratha" NEVER merges into "plain paratha".
 */
export const HINGLISH_ALIASES: readonly AliasEntry[] = [
  // ---- DALS & LEGUMES ----
  {
    aliases: ['dal makhani', 'daal makhani', 'dal makhni', 'daal makhni', 'black dal', 'kali dal', 'दाल मखनी'],
    catalogId: 'dal-makhani-black-urad-butter-cream---standard-home-preparation',
    restaurantCatalogId: 'estimate-dal-makhani-black-lentils-with-butter-cream',
    homemadeCatalogId: 'dal-makhani-black-urad-butter-cream---standard-home-preparation',
    label: 'Dal Makhani',
  },
  {
    aliases: ['dal tadka', 'daal tadka', 'yellow dal tadka', 'peeli dal tadka', 'दाल तड़का'],
    catalogId: 'estimate-toor-dal-arhar-dal-yellow-dal-tadka',
    homemadeCatalogId: 'estimate-toor-dal-arhar-dal-yellow-dal-tadka',
    restaurantCatalogId: 'dal-tadka-restaurant-style-double-tadka---standard-home-preparation',
    label: 'Dal Tadka',
  },
  {
    aliases: ['dal fry', 'daal fry', 'dhaba dal'],
    catalogId: 'estimate-dal-fry-toor-dal-dhaba-style',
    label: 'Dal Fry',
  },
  {
    aliases: ['yellow moong dal', 'moong dal', 'mung dal', 'peeli moong dal', 'मूंग दाल', 'पीली मूंग दाल'],
    catalogId: 'yellow-moong-dal-homestyle-tadka---standard-home-preparation',
    label: 'Yellow Moong Dal',
  },
  {
    aliases: ['green moong dal', 'sabut moong', 'whole moong', 'hara moong'],
    catalogId: 'estimate-green-moong-dal-whole-cooked-gravy',
    label: 'Green Moong Dal',
  },
  {
    aliases: ['toor dal', 'arhar dal', 'tuar dal', 'अरहर दाल', 'तुअर दाल'],
    catalogId: 'toor-dal-arhar-dal-classic-cumin-ghee-tadka---standard-home-preparation',
    label: 'Toor / Arhar Dal',
  },
  {
    aliases: ['masoor dal', 'red lentil dal', 'laal dal', 'lal masoor', 'मसूर दाल'],
    catalogId: 'masoor-dal-red-lentil-homestyle---standard-home-preparation',
    label: 'Masoor Dal',
  },
  {
    aliases: ['chana dal', 'bengal gram dal', 'चना दाल'],
    catalogId: 'chana-dal-bengal-gram-split-dal-with-ghee-hing---standard-home-preparation',
    label: 'Chana Dal',
  },
  {
    aliases: ['urad dal', 'white urad dal', 'उड़द दाल'],
    catalogId: 'estimate-urad-dal-split-white-dal',
    label: 'Urad Dal',
  },
  {
    aliases: ['dal palak', 'palak dal', 'spinach dal'],
    catalogId: 'estimate-dal-palak-spinach-lentil-curry',
    label: 'Dal Palak',
  },
  {
    aliases: ['panchmel dal', 'mix dal', 'mixed dal'],
    catalogId: 'estimate-panchmel-dal-rajasthani-5-lentil-dal',
    label: 'Panchmel Dal',
  },
  {
    aliases: ['rajma chawal', 'rajma masala', 'rajma', 'kidney beans', 'राजमा'],
    catalogId: 'punjabi-rajma-masala-red-kidney-beans-curry---standard-home-preparation',
    label: 'Rajma Masala',
  },
  {
    aliases: ['boiled rajma', 'plain rajma'],
    catalogId: 'estimate-boiled-rajma-plain-salted-kidney-beans',
    label: 'Boiled Rajma',
  },
  {
    aliases: ['chole', 'chhole', 'chana masala', 'chhole masala', 'chickpea curry', 'छोले'],
    catalogId: 'chole-chana-masala-amritsari-chickpeas-curry---standard-home-preparation',
    label: 'Chole / Chana Masala',
  },
  {
    aliases: ['boiled chole', 'boiled chickpeas', 'kabuli chana'],
    catalogId: 'estimate-boiled-chickpeas-kabuli-chana',
    label: 'Boiled Chickpeas',
  },
  {
    aliases: ['kala chana chaat', 'chana chaat'],
    catalogId: 'estimate-boiled-kala-chana-chaat',
    label: 'Kala Chana Chaat',
  },
  {
    aliases: ['kala chana', 'black chana', 'काला चना'],
    catalogId: 'kala-chana-curry-black-chickpeas-gravy---standard-home-preparation',
    label: 'Kala Chana Curry',
  },
  {
    aliases: ['bhuna chana', 'roasted chana', 'sattu chana', 'भुना चना'],
    catalogId: 'roasted-chana-bengal-gram-with-skin-roasted-bhuna-chana',
    label: 'Roasted Chana',
  },
  {
    aliases: ['lobia', 'black eyed peas', 'लोबिया'],
    catalogId: 'lobia-curry-black-eyed-peas-gravy---standard-home-preparation',
    label: 'Lobia Curry',
  },
  {
    aliases: ['sprouted moong', 'moong sprouts', 'ankurit moong', 'sprouts'],
    catalogId: 'estimate-sprouted-moong-salad',
    label: 'Sprouted Moong Salad',
  },
  {
    aliases: ['sambar', 'sambhar', 'सांभर'],
    catalogId: 'sambar-homestyle-drumstick-mixed-veg-sambar---standard-home-preparation',
    label: 'Sambar',
  },
  {
    aliases: ['rasam', 'tomato rasam', 'रसम'],
    catalogId: 'tomato-rasam-pepper-garlic-rasam---standard-home-preparation',
    label: 'Tomato Rasam',
  },
  {
    aliases: ['kadhi pakora', 'punjabi kadhi', 'kadhi', 'कढ़ी', 'कढ़ी पकोड़ा'],
    catalogId: 'punjabi-kadhi-pakora-besan-kadhi-with-fried-fritters---standard-home-preparation',
    label: 'Punjabi Kadhi Pakora',
  },
  {
    aliases: ['gujarati kadhi', 'gujju kadhi'],
    catalogId: 'gujarati-kadhi-sweet-tangy-with-yogurt---standard-home-preparation',
    label: 'Gujarati Kadhi',
  },

  // ---- RICE & GRAINS ----
  {
    aliases: ['jeera rice', 'zeera rice', 'jeera chawal', 'cumin rice', 'जीरा राइस'],
    catalogId: 'jeera-rice-cooked-with-ghee-cumin-seeds',
    homemadeCatalogId: 'estimate-jeera-rice-cooked',
    restaurantCatalogId: 'jeera-rice-cooked-with-ghee-cumin-seeds',
    label: 'Jeera Rice',
  },
  {
    aliases: ['brown rice', 'ब्राउन राइस'],
    catalogId: 'cooked-brown-rice-whole-grain',
    label: 'Brown Rice',
  },
  {
    aliases: ['plain rice', 'white rice', 'steamed rice', 'basmati rice', 'safed chawal', 'boiled rice', 'plain chawal', 'उबले चावल'],
    catalogId: 'cooked-white-rice-basmati-sona-masoori',
    label: 'Plain White Rice',
  },
  {
    aliases: ['curd rice', 'dahi chawal', 'dahi bhaat', 'thayir sadam', 'कर्ड राइस'],
    catalogId: 'curd-rice-thayir-sadam-with-mustard-curry-leaves-tadka',
    label: 'Curd Rice',
  },
  {
    aliases: ['lemon rice', 'chitranna', 'लेमन राइस'],
    catalogId: 'lemon-rice-south-indian-chitranna-with-peanuts',
    label: 'Lemon Rice',
  },
  {
    aliases: ['veg pulao', 'vegetable pulao', 'pulao', 'pulav', 'वेज पुलाव', 'पुलाव'],
    catalogId: 'vegetable-pulao-basmati-rice-matar-carrots-beans-spices',
    label: 'Vegetable Pulao',
  },
  {
    aliases: ['matar pulao', 'peas pulao'],
    catalogId: 'estimate-peas-pulao-matar-pulao',
    label: 'Matar Pulao',
  },
  {
    aliases: ['paneer pulao', 'पनीर पुलाव'],
    catalogId: 'paneer-pulao-basmati-rice-with-saut-ed-paneer-cubes',
    label: 'Paneer Pulao',
  },
  {
    aliases: ['soya pulao', 'सोया पुलाव'],
    catalogId: 'soya-chunks-pulao-high-protein-basmati-rice',
    label: 'Soya Pulao',
  },
  {
    aliases: ['chicken biryani', 'murgh biryani', 'चिकन बिरयानी'],
    catalogId: 'chicken-biryani-dum-cooked-with-chicken-breast-rice',
    label: 'Chicken Biryani',
  },
  {
    aliases: ['mutton biryani', 'मटन बिरयानी'],
    catalogId: 'estimate-mutton-dum-biryani',
    label: 'Mutton Biryani',
  },
  {
    aliases: ['egg biryani', 'anda biryani', 'अंडा बिरयानी'],
    catalogId: 'egg-biryani-dum-basmati-rice-with-2-boiled-eggs',
    label: 'Egg Biryani',
  },
  {
    aliases: ['veg biryani', 'vegetable biryani', 'biryani', 'बिरयानी', 'वेज बिरयानी'],
    catalogId: 'vegetable-biryani-dum-style-with-fried-onions',
    label: 'Veg Biryani',
  },
  {
    aliases: ['moong dal khichdi', 'khichdi', 'khichri', 'खिचड़ी'],
    catalogId: 'moong-dal-khichdi-comfort-homestyle-khichdi-with-ghee',
    label: 'Moong Dal Khichdi',
  },
  {
    aliases: ['oats khichdi'],
    catalogId: 'estimate-oats-khichdi-vegetable',
    label: 'Oats Khichdi',
  },
  {
    aliases: ['bajra khichdi'],
    catalogId: 'estimate-bajra-khichdi',
    label: 'Bajra Khichdi',
  },
  {
    aliases: ['dalia', 'daliya', 'broken wheat', 'दलिया'],
    catalogId: 'estimate-dalia-broken-wheat-cooked',
    label: 'Dalia (Broken Wheat)',
  },
  {
    aliases: ['quinoa', 'किन्वा'],
    catalogId: 'estimate-quinoa-cooked',
    label: 'Quinoa (Cooked)',
  },
  {
    aliases: ['murmura', 'kurmura', 'puffed rice', 'मुरमुरा'],
    catalogId: 'estimate-puffed-rice-murmura-kurmura',
    label: 'Puffed Rice (Murmura)',
  },

  // ---- BREADS ----
  {
    aliases: ['ghee roti', 'ghee chapati', 'chapati with ghee', 'roti with ghee', 'butter roti'],
    catalogId: 'phulka-chapati-with-0-5-tsp-desi-ghee',
    label: 'Chapati (with Ghee)',
  },
  {
    aliases: ['sukha roti', 'plain roti', 'phulka', 'pulka', 'fulka', 'wheat roti', 'atta roti', 'chapati', 'chappati', 'roti', 'रोटी', 'फुल्का', 'चपाती'],
    catalogId: 'phulka-roti-no-ghee-sukha-roti',
    homemadeCatalogId: 'estimate-whole-wheat-roti-phulka-without-ghee',
    label: 'Phulka / Roti',
  },
  {
    aliases: ['butter tandoori roti'],
    catalogId: 'tandoori-roti-butter-tandoori-roti',
    label: 'Butter Tandoori Roti',
  },
  {
    aliases: ['tandoori roti', 'तंदूरी रोटी'],
    catalogId: 'tandoori-roti-plain-atta',
    label: 'Tandoori Roti',
  },
  {
    aliases: ['rumali roti', 'रूमाली रोटी'],
    catalogId: 'rumali-roti',
    label: 'Rumali Roti',
  },
  {
    aliases: ['bajra roti', 'bajre ki roti', 'pearl millet roti', 'बाजरे की रोटी'],
    catalogId: 'bajra-roti-pearl-millet-roti',
    label: 'Bajra Roti',
  },
  {
    aliases: ['jowar roti', 'bhakri', 'jowar bhakri', 'ज्वार की रोटी', 'भाकरी'],
    catalogId: 'jowar-roti-bhakri-sorghum-millet-gluten-free',
    label: 'Jowar Roti / Bhakri',
  },
  {
    aliases: ['ragi roti', 'nachni roti', 'रागी रोटी'],
    catalogId: 'ragi-roti-finger-millet-high-calcium',
    label: 'Ragi Roti',
  },
  {
    aliases: ['makki ki roti', 'makki di roti', 'makke ki roti', 'मक्के की रोटी'],
    catalogId: 'makki-ki-roti-cornmeal-roti',
    label: 'Makki ki Roti',
  },
  {
    aliases: ['aloo paratha', 'aloo parantha', 'alu paratha', 'आलू पराठा'],
    catalogId: 'aloo-paratha-stuffed-potato-1-medium',
    label: 'Aloo Paratha',
  },
  {
    aliases: ['paneer paratha', 'paneer parantha', 'पनीर पराठा'],
    catalogId: 'paneer-paratha-high-protein-stuffed-paneer',
    label: 'Paneer Paratha',
  },
  {
    aliases: ['gobi paratha', 'gobhi paratha', 'gobi parantha', 'गोभी पराठा'],
    catalogId: 'gobi-paratha-cauliflower-stuffed',
    label: 'Gobi Paratha',
  },
  {
    aliases: ['methi paratha', 'methi parantha', 'मेथी पराठा'],
    catalogId: 'methi-paratha-fresh-fenugreek-leaves',
    label: 'Methi Paratha',
  },
  {
    aliases: ['mooli paratha', 'muli paratha', 'मूली पराठा'],
    catalogId: 'estimate-mooli-paratha-stuffed-radish',
    label: 'Mooli Paratha',
  },
  {
    aliases: ['pyaz paratha', 'pyaaz paratha', 'onion paratha'],
    catalogId: 'estimate-pyaz-paratha-stuffed-spiced-onion',
    label: 'Pyaz Paratha',
  },
  {
    aliases: ['sattu paratha', 'सत्तू पराठा'],
    catalogId: 'sattu-paratha-high-protein-roasted-gram-stuffed',
    label: 'Sattu Paratha',
  },
  {
    aliases: ['lachha paratha', 'laccha paratha', 'लच्छा पराठा'],
    catalogId: 'estimate-lachha-paratha-layered-flatbread-with-ghee',
    label: 'Lachha Paratha',
  },
  {
    aliases: ['plain paratha', 'sada paratha', 'plain parantha', 'सादा पराठा'],
    catalogId: 'plain-paratha-homestyle-shallow-fried-1-tsp-oil',
    label: 'Plain Paratha',
  },
  {
    aliases: ['thepla', 'methi thepla', 'थेपला'],
    catalogId: 'gujarati-thepla-methi-thepla-with-spices',
    label: 'Gujarati Thepla',
  },
  {
    aliases: ['garlic naan', 'गार्लिक नान'],
    catalogId: 'garlic-naan-with-butter-roasted-garlic',
    label: 'Garlic Naan',
  },
  {
    aliases: ['butter naan', 'बटर नान'],
    catalogId: 'butter-naan',
    label: 'Butter Naan',
  },
  {
    aliases: ['plain naan', 'naan', 'नान'],
    catalogId: 'naan-plain-tandoori-naan',
    label: 'Plain Naan',
  },
  {
    aliases: ['puri', 'poori', 'पूरी'],
    catalogId: 'puri-poori-deep-fried-whole-wheat-bread',
    label: 'Puri',
  },
  {
    aliases: ['bhatura', 'bhature', 'भटूरा'],
    catalogId: 'bhatura-deep-fried-fermented-bread',
    label: 'Bhatura',
  },
  {
    aliases: ['brown bread', 'wheat bread'],
    catalogId: 'estimate-brown-bread-1-slice',
    label: 'Brown Bread',
  },
  {
    aliases: ['multigrain bread'],
    catalogId: 'estimate-multigrain-bread-1-slice',
    label: 'Multigrain Bread',
  },
  {
    aliases: ['white bread', 'bread', 'ब्रेड'],
    catalogId: 'estimate-white-bread-1-slice',
    label: 'White Bread',
  },

  // ---- SABZI & PANEER ----
  {
    aliases: ['aloo gobi', 'aloo gobhi', 'आलू गोभी'],
    catalogId: 'aloo-gobi-dry-sabzi',
    label: 'Aloo Gobi',
  },
  {
    aliases: ['bhindi masala', 'bhindi sabzi', 'bhindi', 'okra', 'भिंडी'],
    catalogId: 'bhindi-masala-okra-saut-ed-with-onions-spices',
    label: 'Bhindi Masala',
  },
  {
    aliases: ['baingan bharta', 'baigan bharta', 'बैंगन भर्ता'],
    catalogId: 'baingan-bharta-roasted-eggplant-mash-with-spices',
    label: 'Baingan Bharta',
  },
  {
    aliases: ['jeera aloo', 'aloo jeera', 'जीरा आलू'],
    catalogId: 'jeera-aloo-cumin-spiced-potatoes',
    label: 'Jeera Aloo',
  },
  {
    aliases: ['aloo matar', 'aloo mutter', 'आलू मटर'],
    catalogId: 'estimate-aloo-matar-potato-green-peas-curry',
    label: 'Aloo Matar',
  },
  {
    aliases: ['lauki chana dal', 'ghiya chana dal', 'लौकी चना दाल'],
    catalogId: 'lauki-chana-dal-bottle-gourd-with-bengal-gram',
    label: 'Lauki Chana Dal',
  },
  {
    aliases: ['lauki ki sabzi', 'lauki', 'ghiya', 'dudhi', 'bottle gourd', 'लौकी'],
    catalogId: 'estimate-lauki-ki-sabzi-bottle-gourd-curry',
    label: 'Lauki Ki Sabzi',
  },
  {
    aliases: ['torai', 'turai', 'tori', 'तोरई'],
    catalogId: 'torai-turai-sabzi-ridge-gourd-homestyle',
    label: 'Torai / Turai Sabzi',
  },
  {
    aliases: ['karela', 'bitter gourd', 'करेला'],
    catalogId: 'estimate-karela-sabzi-bitter-gourd-fry',
    label: 'Karela Sabzi',
  },
  {
    aliases: ['mix veg', 'mixed veg', 'mixed vegetable', 'mix vegetable', 'मिक्स वेज'],
    catalogId: 'mix-vegetable-curry-carrot-beans-cauliflower-peas',
    label: 'Mix Veg Curry',
  },
  {
    aliases: ['sarson ka saag', 'sarso ka saag', 'सरसों का साग'],
    catalogId: 'estimate-sarson-ka-saag',
    label: 'Sarson Ka Saag',
  },
  {
    aliases: ['palak paneer', 'पालक पनीर'],
    catalogId: 'palak-paneer-spinach-puree-with-cottage-cheese',
    label: 'Palak Paneer',
  },
  {
    aliases: ['paneer butter masala', 'paneer makhani', 'पनीर बटर मसाला'],
    catalogId: 'paneer-butter-masala-makhani-gravy',
    label: 'Paneer Butter Masala',
  },
  {
    aliases: ['shahi paneer', 'शाही पनीर'],
    catalogId: 'estimate-shahi-paneer',
    label: 'Shahi Paneer',
  },
  {
    aliases: ['matar paneer', 'mutter paneer', 'मटर पनीर'],
    catalogId: 'matar-paneer-gravy',
    label: 'Matar Paneer',
  },
  {
    aliases: ['kadai paneer', 'kadhai paneer', 'कढ़ाई पनीर'],
    catalogId: 'kadhai-paneer-bell-peppers-onions-paneer',
    label: 'Kadhai Paneer',
  },
  {
    aliases: ['paneer bhurji', 'पनीर भुर्जी'],
    catalogId: 'paneer-bhurji-scrambled-cottage-cheese-with-spices',
    label: 'Paneer Bhurji',
  },
  {
    aliases: ['paneer tikka', 'पनीर टिक्का'],
    catalogId: 'estimate-paneer-tikka-grilled',
    label: 'Paneer Tikka',
  },
  {
    aliases: ['low fat paneer', 'slim paneer', 'diet paneer'],
    catalogId: 'low-fat-paneer-skim-milk-paneer-raw-grilled',
    label: 'Low-Fat Paneer',
  },
  {
    aliases: ['raw paneer', 'fresh paneer', 'malai paneer', 'कच्चा पनीर'],
    catalogId: 'standard-full-cream-dairy-paneer-raw',
    label: 'Raw Paneer',
  },
  {
    aliases: ['tofu', 'soy paneer', 'टोफू'],
    catalogId: 'firm-tofu-soy-paneer-raw-sliced',
    label: 'Firm Tofu',
  },

  // ---- PROTEIN (EGGS, CHICKEN, FISH, SOYA, WHEY) ----
  {
    aliases: ['egg white', 'egg whites', 'boiled egg white', 'safedi', 'अंडे की सफेदी'],
    catalogId: 'boiled-egg-white-1-large-white',
    label: 'Boiled Egg White',
  },
  {
    aliases: ['egg bhurji', 'anda bhurji', 'scrambled eggs', 'scrambled egg', 'अंडा भुर्जी'],
    catalogId: 'egg-bhurji-scrambled-eggs-2-whole-eggs-onion-tomato-1-tsp-oil',
    label: 'Egg Bhurji',
  },
  {
    aliases: ['omelette', 'omlette', 'omlet', 'egg omelette', 'आमलेट'],
    catalogId: 'estimate-egg-omelette-plain-2-eggs',
    label: 'Egg Omelette',
  },
  {
    aliases: ['egg curry', 'anda curry', 'अंडा करी'],
    catalogId: 'estimate-egg-curry-with-2-boiled-eggs-gravy',
    label: 'Egg Curry',
  },
  {
    aliases: ['boiled egg', 'boiled eggs', 'whole egg', 'egg', 'eggs', 'anda', 'ande', 'अंडा', 'अंडे'],
    catalogId: 'boiled-whole-egg-large-with-yolk',
    label: 'Boiled Whole Egg',
  },
  {
    aliases: ['butter chicken', 'murgh makhani', 'बटर चिकन'],
    catalogId: 'butter-chicken-murgh-makhani',
    label: 'Butter Chicken',
  },
  {
    aliases: ['chicken tikka', 'चिकन टिक्का'],
    catalogId: 'chicken-tikka-tandoori-roasted-6-pieces',
    label: 'Chicken Tikka',
  },
  {
    aliases: ['tandoori chicken', 'तंदूरी चिकन'],
    catalogId: 'estimate-tandoori-chicken-roasted',
    label: 'Tandoori Chicken',
  },
  {
    aliases: ['grilled chicken', 'chicken breast grilled'],
    catalogId: 'grilled-chicken-breast-light-olive-oil-herbs',
    label: 'Grilled Chicken Breast',
  },
  {
    aliases: ['boiled chicken', 'poached chicken'],
    catalogId: 'boiled-poached-chicken-breast-cooked-no-oil',
    label: 'Boiled Chicken Breast',
  },
  {
    aliases: ['chicken breast', 'raw chicken breast'],
    catalogId: 'raw-chicken-breast-skinless-boneless',
    label: 'Chicken Breast (Raw)',
  },
  {
    aliases: ['kadai chicken', 'kadhai chicken'],
    catalogId: 'estimate-kadai-chicken',
    label: 'Kadai Chicken',
  },
  {
    aliases: ['chicken keema', 'keema'],
    catalogId: 'estimate-chicken-keema-minced-chicken-curry',
    label: 'Chicken Keema',
  },
  {
    aliases: ['chicken curry', 'murgi', 'murgh', 'chicken', 'चिकन', 'मुर्गी'],
    catalogId: 'chicken-curry-homestyle-punjabi-gravy',
    label: 'Chicken Curry',
  },
  {
    aliases: ['mutton curry', 'rogan josh', 'mutton', 'मटन'],
    catalogId: 'mutton-curry-rogan-josh',
    label: 'Mutton Curry',
  },
  {
    aliases: ['fish curry', 'machli', 'machhli', 'मछली'],
    catalogId: 'fish-curry-rohu-katla-in-mustard-gravy',
    label: 'Fish Curry',
  },
  {
    aliases: ['soya chunks boiled', 'boiled soya chunks', 'boiled soya'],
    catalogId: 'soya-chunks-boiled-squeezed-yield-3-2x',
    label: 'Soya Chunks (Boiled)',
  },
  {
    aliases: ['soya chunks', 'nutrela', 'soya badi', 'सोया चंक्स'],
    catalogId: 'soya-chunks-dry-raw-nutrela-fortune',
    label: 'Soya Chunks (Dry)',
  },
  {
    aliases: ['whey isolate', 'iso zero', 'iso 100'],
    catalogId: 'muscleblaze-biozyme-gold-100-whey-isolate-rich-chocolate--dry-powder-scoop',
    label: 'Whey Protein Isolate',
  },
  {
    aliases: ['whey protein', 'whey', 'protein shake', 'protein powder', 'व्हे प्रोटीन'],
    catalogId: 'optimum nutrition-gold-standard-100-whey-double-rich-chocolate--dry-powder-scoop',
    label: 'Whey Protein',
  },
  {
    aliases: ['plant protein', 'vegan protein'],
    catalogId: 'the whole truth-plant-protein-dark-chocolate--dry-powder-scoop',
    label: 'Plant Protein',
  },

  // ---- BREAKFAST & SOUTH INDIAN & SNACKS ----
  {
    aliases: ['masala oats', 'मशाला ओट्स', 'मसाला ओट्स'],
    catalogId: 'saffola-masala-oats-classic-masala--dry-raw-oats',
    label: 'Masala Oats',
  },
  {
    aliases: ['rolled oats', 'oats', 'oatmeal', 'ओट्स'],
    catalogId: 'quaker-rolled-oats--dry-raw-oats',
    label: 'Rolled Oats (Dry)',
  },
  {
    aliases: ['poha', 'kanda poha', 'batata poha', 'pohe', 'aval', 'पोहा', 'कांदा पोहा'],
    catalogId: 'poha-kanda-batata-poha-with-peanuts-sev',
    label: 'Kanda Poha',
  },
  {
    aliases: ['upma', 'rava upma', 'suji upma', 'उपमा'],
    catalogId: 'rava-upma-semolina-savory-porridge-with-veggies',
    label: 'Rava Upma',
  },
  {
    aliases: ['rava idli', 'suji idli'],
    catalogId: 'rava-idli-semolina-yogurt-with-mustard-tadka',
    label: 'Rava Idli',
  },
  {
    aliases: ['idli', 'idly', 'इडली'],
    catalogId: 'steamed-idli-soft-rice-urad-dal-batter',
    label: 'Steamed Idli',
  },
  {
    aliases: ['masala dosa', 'मसाला डोसा'],
    catalogId: 'masala-dosa-with-potato-onion-masala-filling',
    label: 'Masala Dosa',
  },
  {
    aliases: ['plain dosa', 'dosa', 'डोसा'],
    catalogId: 'plain-dosa-thin-crispy-fermented-crepe',
    label: 'Plain Dosa',
  },
  {
    aliases: ['medu vada', 'vada', 'wada', 'मेदु वड़ा'],
    catalogId: 'medu-vada-deep-fried-crispy-urad-dal-fritter',
    label: 'Medu Vada',
  },
  {
    aliases: ['uttapam', 'onion uttapam', 'उत्तपम'],
    catalogId: 'onion-uttapam-thick-savory-pancake-with-onions',
    label: 'Onion Uttapam',
  },
  {
    aliases: ['coconut chutney', 'nariyal chutney', 'chutney', 'नारियल चटनी'],
    catalogId: 'coconut-chutney-fresh-grated-coconut-with-mustard-tadka',
    label: 'Coconut Chutney',
  },
  {
    aliases: ['dhokla', 'khaman', 'khaman dhokla', 'ढोकला', 'खमण'],
    catalogId: 'khaman-dhokla-steamed-gram-flour-spongy-cake',
    label: 'Khaman Dhokla',
  },
  {
    aliases: ['samosa', 'समोसा'],
    catalogId: 'samosa-crispy-potato-pea-stuffed-pastry',
    label: 'Samosa',
  },
  {
    aliases: ['pav bhaji', 'पाव भाजी'],
    catalogId: 'pav-bhaji-spiced-mashed-veggies-with-buttered-pav',
    label: 'Pav Bhaji',
  },
  {
    aliases: ['vada pav', 'वड़ा पाव'],
    catalogId: 'vada-pav-batata-vada-in-pav-with-garlic-chutney',
    label: 'Vada Pav',
  },
  {
    aliases: ['pani puri', 'gol gappa', 'golgappa', 'puchka', 'पानी पूरी'],
    catalogId: 'pani-puri-gol-gappa-6-puris-with-spiced-mint-water-aloo',
    label: 'Pani Puri',
  },

  // ---- DAIRY, FATS, SPREADS ----
  {
    aliases: ['greek yogurt', 'epigamia', 'hung curd', 'chakka'],
    catalogId: 'epigamia-greek-yogurt-plain-high-protein-no-added-sugar',
    label: 'Greek Yogurt (Plain)',
  },
  {
    aliases: ['cucumber raita', 'kheera raita'],
    catalogId: 'estimate-cucumber-raita',
    label: 'Cucumber Raita',
  },
  {
    aliases: ['boondi raita', 'बूंदी रायता'],
    catalogId: 'estimate-boondi-raita',
    label: 'Boondi Raita',
  },
  {
    aliases: ['raita', 'रायता'],
    catalogId: 'estimate-onion-tomato-raita',
    label: 'Onion Tomato Raita',
  },
  {
    aliases: ['dahi', 'curd', 'plain curd', 'yogurt', 'दही'],
    catalogId: 'estimate-plain-dahi-curd-cow-milk',
    label: 'Plain Dahi / Curd',
  },
  {
    aliases: ['high protein milk', 'amul protein milk', 'protein milk'],
    catalogId: 'amul-amul-high-protein-milk-250ml-plain-toned-high-protein--dry-powder-scoop',
    label: 'Amul High Protein Milk',
  },
  {
    aliases: ['high protein lassi', 'amul protein lassi', 'protein lassi'],
    catalogId: 'amul-amul-high-protein-lassi-rose-plain-mango--200ml-tetra-pack--dry-powder-scoop',
    label: 'Amul High Protein Lassi',
  },
  {
    aliases: ['high protein chaas', 'high protein buttermilk', 'amul protein buttermilk', 'protein chaas'],
    catalogId: 'amul-amul-high-protein-buttermilk-chaas--200ml-tetra-pack--dry-powder-scoop',
    label: 'Amul High Protein Buttermilk',
  },
  {
    aliases: ['desi ghee', 'ghee', 'clarified butter', 'घी', 'देसी घी'],
    catalogId: 'estimate-desi-ghee-clarified-butter',
    label: 'Desi Ghee',
  },
  {
    aliases: ['amul butter', 'salted butter', 'butter', 'makkhan', 'मक्खन', 'बटर'],
    catalogId: 'estimate-amul-butter-salted',
    label: 'Butter (Salted)',
  },
  {
    aliases: ['cheese slice', 'cheeze slice'],
    catalogId: 'estimate-processed-cheese-slice-amul-britannia',
    label: 'Cheese Slice',
  },
  {
    aliases: ['peanut butter', 'pb', 'पीनट बटर'],
    catalogId: 'pintola-all-natural-peanut-butter-creamy-unsweetened-100-peanuts---direct-spoon-spread',
    label: 'Peanut Butter (Unsweetened)',
  },

  // ---- FRUITS, NUTS & SEEDS ----
  {
    aliases: ['banana', 'bananas', 'kela', 'kele', 'केला', 'केले'],
    catalogId: 'estimate-banana',
    label: 'Banana',
  },
  {
    aliases: ['apple', 'apples', 'seb', 'सेब'],
    catalogId: 'estimate-apple',
    label: 'Apple',
  },
  {
    aliases: ['mango', 'aam', 'आम'],
    catalogId: 'estimate-mango',
    label: 'Mango',
  },
  {
    aliases: ['guava', 'amrood', 'अमरूद'],
    catalogId: 'estimate-guava',
    label: 'Guava (Amrood)',
  },
  {
    aliases: ['papaya', 'papita', 'पपीता'],
    catalogId: 'estimate-papaya',
    label: 'Papaya',
  },
  {
    aliases: ['orange', 'santra', 'mosambi', 'sweet lime', 'संतरा', 'मौसंबी'],
    catalogId: 'estimate-orange',
    label: 'Orange / Mosambi',
  },
  {
    aliases: ['pomegranate', 'anaar', 'anar', 'अनार'],
    catalogId: 'estimate-pomegranate',
    label: 'Pomegranate',
  },
  {
    aliases: ['sweet potato', 'shakarkandi', 'शकरकंद'],
    catalogId: 'sweet-potato-boiled-shakarkandi',
    label: 'Sweet Potato (Boiled)',
  },
  {
    aliases: ['soaked almonds', 'bheege badam', 'soaked badam'],
    catalogId: 'soaked-almonds-skin-peeled',
    label: 'Soaked Almonds',
  },
  {
    aliases: ['almond', 'almonds', 'badam', 'बादाम'],
    catalogId: 'raw-almonds-badam',
    label: 'Raw Almonds (Badam)',
  },
  {
    aliases: ['walnut', 'walnuts', 'akhrot', 'अखरोट'],
    catalogId: 'walnuts-akhrot-halves',
    label: 'Walnuts (Akhrot)',
  },
  {
    aliases: ['cashew', 'cashews', 'kaju', 'काजू'],
    catalogId: 'cashews-kaju',
    label: 'Cashews (Kaju)',
  },
  {
    aliases: ['pistachio', 'pistachios', 'pista', 'पिस्ता'],
    catalogId: 'pistachios-pista-roasted-salted-plain',
    label: 'Pistachios (Pista)',
  },
  {
    aliases: ['chia seeds', 'chia', 'चिया बीज'],
    catalogId: 'chia-seeds-raw-dry',
    label: 'Chia Seeds',
  },
  {
    aliases: ['flax seeds', 'flaxseed', 'alsi', 'अलसी'],
    catalogId: 'flax-seeds-alsi-roasted-ground',
    label: 'Flax Seeds (Alsi)',
  },
  {
    aliases: ['pumpkin seeds', 'kaddu ke beej'],
    catalogId: 'pumpkin-seeds-kaddu-ke-beej-raw-roasted',
    label: 'Pumpkin Seeds',
  },
  {
    aliases: ['sunflower seeds', 'surajmukhi beej'],
    catalogId: 'sunflower-seeds-surajmukhi-beej',
    label: 'Sunflower Seeds',
  },

  // ---- SWEETS ----
  {
    aliases: ['gulab jamun', 'गुलाब जामुन'],
    catalogId: 'estimate-gulab-jamun-in-sugar-syrup',
    label: 'Gulab Jamun',
  },
  {
    aliases: ['rasgulla', 'रसगुल्ला'],
    catalogId: 'estimate-rasgulla-in-light-sugar-syrup',
    label: 'Rasgulla',
  },
  {
    aliases: ['gajar halwa', 'gajar ka halwa', 'गाजर का हलवा'],
    catalogId: 'estimate-gajar-ka-halwa-carrot-pudding-with-ghee-milk',
    label: 'Gajar Ka Halwa',
  },
  {
    aliases: ['kheer', 'payasam', 'खीर'],
    catalogId: 'estimate-kheer-payasam-rice-milk-pudding',
    label: 'Kheer / Payasam',
  },
  {
    aliases: ['besan ladoo', 'besan laddu', 'besan laddoo', 'बेसन लड्डू'],
    catalogId: 'estimate-besan-ladoo',
    label: 'Besan Ladoo',
  },
  {
    aliases: ['motichoor ladoo', 'ladoo', 'laddu', 'laddoo', 'लड्डू'],
    catalogId: 'estimate-motichoor-ladoo',
    label: 'Motichoor Ladoo',
  },
  {
    aliases: ['rasmalai', 'रसमलाई'],
    catalogId: 'estimate-rasmalai-cottage-cheese-dumplings-in-saffron-milk',
    label: 'Rasmalai',
  },
  {
    aliases: ['kaju katli', 'काजू कतली'],
    catalogId: 'estimate-kaju-katli-cashew-fudge',
    label: 'Kaju Katli',
  },
];

/**
 * Ambiguous bare nouns that MUST ask the user to disambiguate before being marked verified.
 * Every option points to a REAL ID in `mobile/src/data/indianFoodCatalog.json`.
 */
export const DISAMBIGUATION_GROUPS: readonly DisambiguationGroup[] = [
  {
    triggers: ['rice', 'chawal', 'bhaat', 'bhat', 'चावल', 'भात'],
    prompt: 'What kind of rice?',
    options: [
      { catalogId: 'cooked-white-rice-basmati-sona-masoori', label: 'Plain rice', subtitle: 'Steamed white / basmati' },
      { catalogId: 'jeera-rice-cooked-with-ghee-cumin-seeds', label: 'Jeera rice', subtitle: 'Ghee & cumin tempered' },
      { catalogId: 'cooked-brown-rice-whole-grain', label: 'Brown rice', subtitle: 'Whole grain' },
      { catalogId: 'vegetable-pulao-basmati-rice-matar-carrots-beans-spices', label: 'Veg pulao', subtitle: 'With veggies & spices' },
      { catalogId: 'vegetable-biryani-dum-style-with-fried-onions', label: 'Biryani', subtitle: 'Dum style' },
    ],
  },
  {
    triggers: ['dal', 'daal', 'dhal', 'दाल'],
    prompt: 'Which dal did you have?',
    options: [
      { catalogId: 'estimate-toor-dal-arhar-dal-yellow-dal-tadka', label: 'Dal tadka', subtitle: 'Homestyle yellow dal', variantHint: 'homemade' },
      { catalogId: 'dal-makhani-black-urad-butter-cream---standard-home-preparation', label: 'Dal makhani', subtitle: 'Black urad, butter & cream' },
      { catalogId: 'yellow-moong-dal-homestyle-tadka---standard-home-preparation', label: 'Moong dal', subtitle: 'Light yellow split' },
      { catalogId: 'toor-dal-arhar-dal-classic-cumin-ghee-tadka---standard-home-preparation', label: 'Toor / Arhar', subtitle: 'Cumin ghee tadka' },
      { catalogId: 'chana-dal-bengal-gram-split-dal-with-ghee-hing---standard-home-preparation', label: 'Chana dal', subtitle: 'Split Bengal gram' },
    ],
  },
  {
    triggers: ['paratha', 'parantha', 'parotta', 'पराठा', 'पराँठा'],
    prompt: 'Which paratha?',
    options: [
      { catalogId: 'plain-paratha-homestyle-shallow-fried-1-tsp-oil', label: 'Plain paratha', subtitle: 'Shallow fried, 1 tsp oil' },
      { catalogId: 'aloo-paratha-stuffed-potato-1-medium', label: 'Aloo paratha', subtitle: 'Stuffed potato' },
      { catalogId: 'paneer-paratha-high-protein-stuffed-paneer', label: 'Paneer paratha', subtitle: 'Stuffed paneer' },
      { catalogId: 'gobi-paratha-cauliflower-stuffed', label: 'Gobi paratha', subtitle: 'Stuffed cauliflower' },
    ],
  },
  {
    triggers: ['sabzi', 'subzi', 'sabji', 'bhaji', 'veg curry', 'सब्जी', 'भाजी'],
    prompt: 'Which sabzi?',
    options: [
      { catalogId: 'aloo-gobi-dry-sabzi', label: 'Aloo gobi', subtitle: 'Dry sabzi' },
      { catalogId: 'mix-vegetable-curry-carrot-beans-cauliflower-peas', label: 'Mixed veg', subtitle: 'Carrot, beans, peas' },
      { catalogId: 'bhindi-masala-okra-saut-ed-with-onions-spices', label: 'Bhindi', subtitle: 'Okra sautéed' },
      { catalogId: 'palak-paneer-spinach-puree-with-cottage-cheese', label: 'Palak paneer', subtitle: 'Spinach & paneer' },
    ],
  },
  {
    triggers: ['paneer', 'पनीर'],
    prompt: 'Which paneer dish?',
    options: [
      { catalogId: 'standard-full-cream-dairy-paneer-raw', label: 'Raw paneer', subtitle: 'Full-cream dairy block' },
      { catalogId: 'low-fat-paneer-skim-milk-paneer-raw-grilled', label: 'Low-fat paneer', subtitle: 'High protein, skim milk' },
      { catalogId: 'paneer-bhurji-scrambled-cottage-cheese-with-spices', label: 'Paneer bhurji', subtitle: 'Scrambled with spices' },
      { catalogId: 'palak-paneer-spinach-puree-with-cottage-cheese', label: 'Palak paneer', subtitle: 'Spinach gravy' },
      { catalogId: 'kadhai-paneer-bell-peppers-onions-paneer', label: 'Kadhai paneer', subtitle: 'Bell pepper gravy' },
    ],
  },
  {
    triggers: ['lassi', 'लस्सी'],
    prompt: 'Which lassi?',
    options: [
      { catalogId: 'amul-amul-high-protein-lassi-rose-plain-mango--200ml-tetra-pack--dry-powder-scoop', label: 'Amul Protein Lassi', subtitle: '200 ml tetra pack (15g protein)', variantHint: 'packaged' },
    ],
  },
  {
    triggers: ['chaas', 'buttermilk', 'chach', 'छाछ'],
    prompt: 'Which buttermilk?',
    options: [
      { catalogId: 'amul-amul-high-protein-buttermilk-chaas--200ml-tetra-pack--dry-powder-scoop', label: 'Amul Protein Chaas', subtitle: '200 ml tetra pack (15g protein)', variantHint: 'packaged' },
    ],
  },
];

/**
 * Terms that are commonly spoken/typed in India but are NOT yet in the local
 * 466-item catalog. Returning honest `not_found` prevents fabricating nutrition
 * or silently mapping e.g. regular milk -> Amul High Protein Milk.
 */
export const KNOWN_UNCATALOGED_TERMS: ReadonlyMap<string, string> = new Map([
  ['khajoor', 'Dates (khajoor) are not in the offline catalog yet. Add manually or search online.'],
  ['khajur', 'Dates (khajoor) are not in the offline catalog yet. Add manually or search online.'],
  ['date', 'Dates are not in the offline catalog yet. Add manually or search online.'],
  ['dates', 'Dates are not in the offline catalog yet. Add manually or search online.'],
  ['खजूर', 'Dates (khajoor) are not in the offline catalog yet. Add manually or search online.'],
  ['chai', 'Masala chai / tea is not in the offline catalog yet. Add custom calories & sugar manually.'],
  ['tea', 'Tea / chai is not in the offline catalog yet. Add custom calories & sugar manually.'],
  ['masala chai', 'Masala chai is not in the offline catalog yet. Add custom calories & sugar manually.'],
  ['green tea', 'Green tea is not in the offline catalog yet (unsweetened ≈ 0 kcal). Add manually to log.'],
  ['black tea', 'Black tea is not in the offline catalog yet. Add manually to log.'],
  ['चाय', 'Chai is not in the offline catalog yet. Add custom calories & sugar manually.'],
  ['coffee', 'Coffee is not in the offline catalog yet. Add manually to log.'],
  ['milk', 'Regular cow/buffalo/toned milk is not in the offline catalog (only Amul High Protein Milk is listed). Add manually or choose High Protein Milk.'],
  ['doodh', 'Regular milk (doodh) is not in the offline catalog (only Amul High Protein Milk is listed). Add manually or choose High Protein Milk.'],
  ['dudh', 'Regular milk (doodh) is not in the offline catalog (only Amul High Protein Milk is listed). Add manually or choose High Protein Milk.'],
  ['दूध', 'Regular milk (doodh) is not in the offline catalog (only Amul High Protein Milk is listed). Add manually or choose High Protein Milk.'],
  ['besan chilla', 'Besan chilla is not in the offline catalog yet. Add manually to log.'],
  ['moong dal chilla', 'Moong dal chilla is not in the offline catalog yet. Add manually to log.'],
  ['chilla', 'Chilla is not in the offline catalog yet. Add manually to log.'],
  ['sattu', 'Plain sattu drink/powder is not in the offline catalog yet (only Sattu Paratha is listed). Add manually to log.'],
]);

/**
 * Variant detection keywords (EN + Hinglish).
 */
export const VARIANT_PATTERNS: ReadonlyArray<{ variant: VariantType; patterns: readonly string[] }> = [
  {
    variant: 'homemade',
    patterns: ['homemade', 'home made', 'home-made', 'ghar ka', 'ghar ki', 'ghar ke', 'gharka', 'gharpar', 'homestyle', 'home style', 'mummy ke', 'maa ke'],
  },
  {
    variant: 'restaurant',
    patterns: ['restaurant', 'hotel', 'dhaba', 'takeout', 'takeaway', 'take away', 'swiggy', 'zomato', 'ordered', 'bahar ka', 'bahar ki', 'bahar se', 'canteen', 'cafe'],
  },
  {
    variant: 'packaged',
    patterns: ['packaged', 'packet', 'packed', 'store bought', 'store', 'branded', 'brand', 'tetra pack', 'sachet', 'box'],
  },
];

/**
 * Conversational fillers and stopwords stripped before matching food names.
 */
export const NOTE_FILLER_PHRASES: readonly string[] = [
  'i ate',
  'i had',
  'i drank',
  'just had',
  'just ate',
  'for breakfast',
  'for lunch',
  'for dinner',
  'for snack',
  'for snacks',
  'in breakfast',
  'in lunch',
  'in dinner',
  'in the morning',
  'at night',
  'lunch me',
  'lunch mein',
  'dinner me',
  'dinner mein',
  'breakfast me',
  'breakfast mein',
  'subah me',
  'subah mein',
  'raat ko',
  'raat me',
  'sham ko',
  'shaam ko',
  'dopahar ko',
  'dopahar me',
  'maine aaj',
  'aaj maine',
  'maine',
  'main ne',
  'मैंने',
  'आज मैंने',
  'आज',
  'khaya tha',
  'khayi thi',
  'khaye the',
  'khaya',
  'khayi',
  'khaye',
  'खाया',
  'खाई',
  'खाये',
  'liya tha',
  'liya',
  'li thi',
  'piya tha',
  'piya',
  'pi thi',
  'लिया',
  'पिया',
  'aaj',
  'subah',
  'dopahar',
  'raat',
  'sham',
  'shaam',
  'nashta',
  'nashte me',
  'of',
  'some extra',
  'approx',
  'approximately',
  'around',
  'about',
];

export function detectVariantFromText(text: string): VariantType {
  const lower = (text || '').toLowerCase();
  for (const group of VARIANT_PATTERNS) {
    if (group.patterns.some((p) => lower.includes(p))) {
      return group.variant;
    }
  }
  return 'unknown';
}

export function resolveAliasCatalogId(entry: AliasEntry, variant: VariantType): string {
  if (variant === 'restaurant' && entry.restaurantCatalogId) {
    return entry.restaurantCatalogId;
  }
  if (variant === 'homemade' && entry.homemadeCatalogId) {
    return entry.homemadeCatalogId;
  }
  return entry.catalogId;
}
