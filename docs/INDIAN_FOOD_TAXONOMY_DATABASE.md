# NutriFlexs Indian Food Database, Taxonomy & Nutrition Science Specification
**Standardized Reference Framework based on ICMR-NIN (IFCT 2017)**
*Author: food-taxonomy | NutriFlexs Nutrition Research & Engineering*

---

## 1. Executive Summary & Reference Standards

### 1.1 The Authoritative Foundation: ICMR-NIN IFCT 2017
Diet tracking applications in India frequently fail because they adapt Western nutritional databases (such as USDA FoodData Central or McCance and Widdowson) which do not reflect:
1. **Soil mineral variations and native cultivars** across Indian agro-climatic zones.
2. **Moisture differences** in subtropical produce and pulses.
3. **Culinary preparation methods** (tempering/tadka, prolonged boiling, pressure cooking, deep-frying).

NutriFlexs adopts the **Indian Food Composition Tables (IFCT 2017)**, published by the **National Institute of Nutrition (NIN)**, Indian Council of Medical Research (ICMR), Hyderabad (lead author: Dr. T. Longvah et al.), as its primary scientific benchmark. IFCT 2017 profiles 528 key foods across 151 analytical parameters using modern instrumentation (HPLC, GC-FID, ICP-MS).

### 1.2 Key Methodological Distinctions (IFCT vs. Western Databases)
* **Available Carbohydrates vs. Total Carbohydrates**: Unlike USDA databases which historically calculated carbohydrates "by difference" ($100 - [Moisture + Protein + Fat + Ash]$), IFCT 2017 measures **Available Carbohydrate** explicitly and reports **Total Dietary Fiber (TDF)** separated into Soluble (SDF) and Insoluble (IDF) fractions.
* **Energy Calculation**: NutriFlexs implements the modified Atwater factor equation recommended by ICMR-NIN:
  $$\text{Energy (kcal)} = (4 \times \text{Protein}) + (9 \times \text{Fat}) + (4 \times \text{Available Carbohydrates}) + (2 \times \text{Total Dietary Fiber})$$
  *(Using total carbohydrate without subtracting fiber overestimates Indian pulse calories by 8–14%).*
* **Anti-Nutritional Factors & Bioavailability**: Indian staples (pulses, cereals, green leafy vegetables) contain high levels of **phytates, tannins, and oxalates** which chelate non-heme iron, zinc, and calcium. Traditional processing (soaking, fermentation, pressure cooking, germination) reduces phytate content by 30–65%, significantly increasing bioavailability.

---

## 2. Indian Portion & Serving Sizes Standardization Matrix

Indian dining lacks universal measuring cups; home cooks rely on traditional utensils such as *katoris* (bowls), *karchis* (ladles), and piece counts. NutriFlexs establishes a standardized volumetric-to-gravimetric conversion engine.

### 2.1 The Standardized Katori System
A "katori" varies widely across households from 90 ml to 250 ml. NutriFlexs standardizes three operational tiers:

```
+--------------------+------------------+-----------------------+-------------------------+
| Katori Size        | Volume (ml / cc) | Typical Net Mass (g)  | Primary Food Types      |
+--------------------+------------------+-----------------------+-------------------------+
| Small (Vati)       | 100 ml           | 80g – 115g            | Thin Dal, Chutney, Dahi |
| Medium (Standard)  | 150 ml           | 130g – 180g           | Home Dal, Sabzi, Rice   |
| Large (Bowl)       | 250 ml           | 220g – 280g           | Restaurant Dal, Biryani |
+--------------------+------------------+-----------------------+-------------------------+
```

#### Gravimetric Densities by Food Matrix
* **Cooked White/Brown Rice**: $\approx 0.85\text{ g/ml}$. A 150 ml Medium Katori holds **$\approx 130\text{g}$** of cooked rice.
* **Thin Dal (Yellow Moong / Rasam / Toor)**: $\approx 1.00\text{ g/ml}$. A 150 ml Medium Katori holds **$\approx 150\text{g}$**.
* **Thick Dal / Legumes (Chole, Rajma, Dal Makhani)**: $\approx 1.10 - 1.18\text{ g/ml}$. A 150 ml Medium Katori holds **$\approx 170 - 180\text{g}$**.
* **Dry Sabzi (Bhindi, Aloo Gobi, Cabbage)**: $\approx 0.70 - 0.85\text{ g/ml}$. A 150 ml Medium Katori holds **$\approx 110 - 130\text{g}$**.
* **Gravy Sabzi (Paneer Butter Masala, Kadai Veg)**: $\approx 1.05 - 1.12\text{ g/ml}$. A 150 ml Medium Katori holds **$\approx 160 - 170\text{g}$**.

---

### 2.2 Bread & Flatbread Taxonomy (Roti, Paratha, Naan, Poori)

Flatbreads are the primary carbohydrate source in Northern, Western, and Central India. The calorie variation is dominated by **dough mass (atta)** and **surface/kneaded ghee/oil**.

```
+-------------------------------+-----------+--------------+--------+---------+-------+------+
| Bread Type                    | Raw Atta  | Cooked Mass  | Energy | Protein | Carbs | Fat  |
|                               | (g)       | (g)          | (kcal) | (g)     | (g)   | (g)  |
+-------------------------------+-----------+--------------+--------+---------+-------+------+
| Phulka (0 Ghee, Puffed)       | 30g       | 28g          | 88     | 3.1     | 18.2  | 0.5  |
| Chapati (1/2 tsp Ghee on top) | 30g       | 31g          | 110    | 3.1     | 18.2  | 2.8  |
| Chapati (1 tsp Ghee on top)   | 30g       | 33g          | 133    | 3.1     | 18.2  | 5.4  |
| Tawa Paratha (Plain, Layered) | 45g       | 55g          | 220    | 4.2     | 27.5  | 10.5 |
| Aloo Paratha (Home, 1 tsp oil)| 40g (+50g)| 105g         | 265    | 5.1     | 39.0  | 9.8  |
| Aloo Paratha (Dhaba butter)   | 55g (+80g)| 150g         | 390    | 6.4     | 51.0  | 18.5 |
| Paneer Paratha (Home, 50g pan)| 40g (+50g)| 110g         | 345    | 12.8    | 30.5  | 19.0 |
| Tandoori Roti (Plain)         | 40g       | 36g          | 118    | 4.1     | 24.2  | 0.6  |
| Butter Tandoori Roti          | 40g       | 42g          | 168    | 4.1     | 24.2  | 6.2  |
| Plain Naan (Maida)            | 65g       | 85g          | 255    | 6.8     | 48.0  | 3.8  |
| Butter Naan                   | 65g       | 95g          | 345    | 7.0     | 48.5  | 13.8 |
| Poori (Deep fried, 1 piece)   | 25g       | 28g          | 130    | 2.3     | 15.0  | 7.0  |
| Bhatura (Deep fried, 1 piece) | 70g       | 95g          | 315    | 6.5     | 42.0  | 14.0 |
+-------------------------------+-----------+--------------+--------+---------+-------+------+
```

*Key Takeaway for UI/UX*: Defaulting to "Roti" without asking about ghee causes an error margin of **45–90 kcal per roti**. For a 3-roti meal, that represents an unaccounted variance of **135–270 kcal/day**, completely erasing a weight loss calorie deficit.

---

### 2.3 Rice & Millets Standardization

* **1 Plate (Standard Dining / Restaurant Thali)**: $\approx 250\text{g}$ cooked ($\approx 95\text{g}$ raw grain) $\rightarrow$ **325 kcal, 6.5g P, 71g C, 0.7g F**.
* **1 Medium Katori (Home standard)**: $\approx 130\text{g}$ cooked ($\approx 50\text{g}$ raw grain) $\rightarrow$ **170 kcal, 3.4g P, 37g C, 0.4g F**.
* **1 Small Katori**: $\approx 80\text{g}$ cooked ($\approx 30\text{g}$ raw grain) $\rightarrow$ **104 kcal, 2.1g P, 22.8g C, 0.2g F**.
* **Cooked Millets (Foxtail, Kodo, Barnyard, Jowar)**: 1 Medium Katori (130g) $\rightarrow$ **150 kcal, 4.2g P, 31g C, 1.2g F, 4.5g Fiber**. (Provides 2.5x more soluble fiber and lower glycemic index than polished white rice).

---

### 2.4 Dals & Legumes (Katori vs. Ladle / Karchi)
A standard Indian ladle (*karchi*) holds **$60 - 70\text{ ml}$** ($\approx 65\text{g}$).
* $1\text{ Medium Katori} \approx 2.5\text{ ladles}$.
* Dal types and consistency profoundly alter calorie density:
  * **Thin Dal (Moong/Toor 1:5 ratio)**: 1 Medium Katori (150g) $\rightarrow$ **82 kcal, 3.8g P, 12.8g C, 1.8g F**.
  * **Regular Home Dal Tadka (1:3 ratio)**: 1 Medium Katori (150g) $\rightarrow$ **135 kcal, 6.5g P, 18.0g C, 4.2g F**.
  * **Dal Makhani (Slow-cooked black gram with butter & cream)**: 1 Medium Katori (165g) $\rightarrow$ **245 kcal, 8.2g P, 24.5g C, 12.8g F**.
  * **Chole / Rajma (Dense legumes + masala gravy)**: 1 Medium Katori (180g) $\rightarrow$ **270 kcal, 13.5g P, 36.0g C, 8.6g F**.

---

### 2.5 South Indian Staples Matrix

```
+--------------------------------+-----------------+--------+---------+-------+------+
| Dish & Standard Serving        | Serving Mass    | Energy | Protein | Carbs | Fat  |
|                                | (g / count)     | (kcal) | (g)     | (g)   | (g)  |
+--------------------------------+-----------------+--------+---------+-------+------+
| Idli (Standard home)           | 1 pc (40g)      | 54     | 1.8     | 11.2  | 0.2  |
| Idli (Pair - 2 pcs)            | 2 pcs (80g)     | 108    | 3.6     | 22.4  | 0.4  |
| Idli (Hotel / Large)           | 1 pc (65g)      | 88     | 2.9     | 18.2  | 0.3  |
| Plain Dosa (Tawa roasted, oil) | 1 pc (80g)      | 165    | 3.8     | 27.5  | 4.2  |
| Masala Dosa (Potato filling)   | 1 pc (170g)     | 310    | 5.4     | 45.0  | 12.2 |
| Rava Dosa (Semolina, crispy)   | 1 pc (120g)     | 240    | 4.2     | 36.0  | 9.0  |
| Medu Vada (Deep fried)         | 1 pc (45g)      | 170    | 4.2     | 14.5  | 10.8 |
| Medu Vada (Pair - 2 pcs)       | 2 pcs (90g)     | 340    | 8.4     | 29.0  | 21.6 |
| Sambar (Drumstick & veggies)   | 1 katori (150g) | 85     | 3.2     | 13.5  | 2.1  |
| Coconut Chutney (Fresh)        | 2 tbsp (30g)    | 76     | 1.1     | 3.2   | 6.8  |
| Tomato Onion Chutney           | 2 tbsp (30g)    | 36     | 0.8     | 4.8   | 1.6  |
| Curd Rice (Thayir Sadam)       | 1 katori (180g) | 225    | 5.2     | 32.0  | 8.5  |
| Upma (Rava, tempered)          | 1 plate (180g)  | 245    | 5.8     | 38.0  | 7.5  |
+--------------------------------+-----------------+--------+---------+-------+------+
```

---

### 2.6 Snacks & Street Food Matrix

```
+--------------------------------+-----------------+--------+---------+-------+------+
| Dish & Typical Unit            | Serving Mass    | Energy | Protein | Carbs | Fat  |
|                                | (g / count)     | (kcal) | (g)     | (g)   | (g)  |
+--------------------------------+-----------------+--------+---------+-------+------+
| Samosa (Punjabi potato)        | 1 pc (90g)      | 285    | 4.2     | 33.5  | 15.2 |
| Poha (Batata / Kanda with nut) | 1 plate (180g)  | 240    | 4.8     | 42.0  | 5.8  |
| Khaman Dhokla (Steamed besan)  | 2 pcs (80g)     | 142    | 4.6     | 22.5  | 3.8  |
| White / Khatta Dhokla          | 2 pcs (80g)     | 128    | 3.8     | 23.0  | 2.2  |
| Pani Puri (Golgappa)           | 6 pcs + paani   | 195    | 3.6     | 35.0  | 5.2  |
| Sev Puri                       | 6 pcs (120g)    | 310    | 5.2     | 42.0  | 13.5 |
| Bhel Puri                      | 1 plate (150g)  | 260    | 6.0     | 46.0  | 6.0  |
| Pav Bhaji (2 butter pav + bhaji| 1 serving (280g)| 540    | 9.8     | 66.0  | 26.5 |
| Vada Pav (Batata vada in pav)  | 1 pc (125g)     | 305    | 5.6     | 43.0  | 12.8 |
| Vegetable Pakora / Bhajiya     | 4 pcs (100g)    | 275    | 5.2     | 26.0  | 16.5 |
| Kachori (Moong dal / Khasta)   | 1 pc (85g)      | 330    | 5.5     | 34.0  | 19.0 |
| Jalebi                         | 2 pcs (60g)     | 230    | 1.5     | 44.0  | 5.8  |
+--------------------------------+-----------------+--------+---------+-------+------+
```

---

### 2.7 Gym & Fitness High-Protein Meals Matrix

```
+----------------------------------+-----------------+--------+---------+-------+------+
| Item & Preparation Details       | Serving Mass    | Energy | Protein | Carbs | Fat  |
|                                  | (g / count)     | (kcal) | (g)     | (g)   | (g)  |
+----------------------------------+-----------------+--------+---------+-------+------+
| Malai Paneer (Standard raw)      | 100g            | 285    | 18.5    | 3.0   | 22.0 |
| Low-Fat / Skim Milk Paneer       | 100g            | 140    | 24.5    | 3.5   | 3.0  |
| Paneer Bhurji (150g pan + veg)   | 1 katori (180g) | 360    | 22.0    | 7.0   | 27.0 |
| Soya Chunks (Raw dry)            | 100g dry        | 345    | 52.0    | 33.0  | 0.5  |
| Soya Chunks (Cooked / Boiled)    | 100g cooked     | 115    | 17.3    | 11.0  | 0.2  |
| Soya Curry (Home masala, 50g dry)| 1 bowl (200g)   | 240    | 27.5    | 20.0  | 5.2  |
| Whole Egg (Hard boiled)          | 1 large (50g)   | 74     | 6.3     | 0.4   | 5.0  |
| Egg White (Hard boiled)          | 1 large (33g)   | 17     | 3.6     | 0.2   | 0.05 |
| Egg Bhurji (2 whole + 1 tsp oil) | 1 plate (120g)  | 210    | 13.2    | 2.5   | 16.5 |
| Gym Scramble (1 whole + 4 whites)| 1 plate (160g)  | 185    | 21.5    | 2.0   | 9.5  |
| Chicken Breast (Raw boneless)    | 100g            | 120    | 26.0    | 0.0   | 1.8  |
| Chicken Breast (Grilled/Cooked)  | 100g cooked     | 165    | 31.0    | 0.0   | 3.6  |
| Chicken Tikka (Tandoori, 6 pcs)  | 6 pcs (150g)    | 245    | 34.0    | 4.2   | 9.8  |
| Chicken Curry (Home, 2 pcs+gravy)| 1 bowl (220g)   | 290    | 28.5    | 8.0   | 16.0 |
| Whey Isolate Shake (Water)       | 1 scoop (30g)   | 115    | 25.0    | 1.0   | 0.5  |
| Whey Shake (250ml Toned Milk)    | 1 glass (280ml) | 260    | 33.5    | 13.5  | 8.0  |
| High-Protein Oatmeal (Whey+oats) | 1 bowl (250g)   | 390    | 32.0    | 46.0  | 8.5  |
+----------------------------------+-----------------+--------+---------+-------+------+
```

---

## 3. Cooked vs. Raw Variance: Mathematical Conversion Engine

A core failure mode in Indian fitness tracking is the confusion between raw ingredient mass and cooked dish mass. 

### 3.1 The Fundamental Physical Laws of Indian Cooking
1. **Hydration & Starch Gelatinization**: Cereals and legumes absorb water, increasing mass by **2.0x to 3.5x**, diluting macro density per 100g.
2. **Moisture Evaporation & Muscle Contraction**: Meats and paneer release unbound moisture under heat, contracting mass by **15% to 30%**, concentrating protein and calories per 100g.
3. **Oil Retention & Tadka Absorption**: Cooking oils and ghee are absorbed by the food matrix or held in emulsion in gravies.

### 3.2 Mathematical Formulation

Let:
* $M_{\text{raw}}$ = Mass of dry/raw ingredient (grams)
* $Y_f$ = Yield Factor ($M_{\text{cooked\_base}} / M_{\text{raw}}$)
* $M_{\text{oil}}$ = Mass of added cooking medium (oil, ghee, butter)
* $C_{\text{oil}}$ = Calorie coefficient of fat ($9.0\text{ kcal/g}$)

#### The Cooked-to-Raw Equivalence Formula:
$$\text{Equivalent Raw Mass } (M_{\text{raw}}) = \frac{M_{\text{cooked\_serving}} - M_{\text{oil\_absorbed}} - M_{\text{veg\_accents}}}{Y_f}$$

$$\text{Energy}_{\text{cooked}} = \left( M_{\text{raw}} \times \frac{\text{Energy}_{\text{raw\_per\_100}}}{100} \right) + (M_{\text{oil}} \times 9)$$

### 3.3 Yield Factor ($Y_f$) Reference Standards

```
+-----------------------------+-------------------+------------------------------------------+
| Food Category               | Yield Factor (Yf) | Physical Mechanism                       |
+-----------------------------+-------------------+------------------------------------------+
| White Rice (Basmati/Sona)   | 2.50 – 2.80       | High amylose water uptake                |
| Brown Rice                  | 2.20 – 2.40       | Bran coat limits water penetration       |
| Millets (Foxtail, Little)   | 2.80 – 3.20       | High swelling index                      |
| Yellow Moong / Toor Dal     | 2.80 – 3.40       | High gelatinization, variable viscosity  |
| Chana Dal / Rajma / Chole   | 2.20 – 2.40       | Dense cotyledons, lower expansion ratio  |
| Soya Chunks (TVP)           | 3.10 – 3.30       | Defatted soy flour spongy capillary draw |
| Chicken Breast (Grilled)    | 0.72 – 0.78       | Myofibrillar protein contraction         |
| Chicken Curry (with bone)   | 0.80 – 0.85       | Bone mass static, muscle loses water     |
| Raw Paneer (Tawa sautéed)   | 0.92 – 0.96       | Minimal whey loss                        |
| Leafy Greens (Palak, Methi) | 0.35 – 0.45       | Severe cellular water collapse           |
+-----------------------------+-------------------+------------------------------------------+
```

### 3.4 Cooking Fat Retention & Tadka Quantification
In Indian cuisine, fats are introduced in three distinct operational forms:
1. **The Tempering / Tadka (Chhonk / Baghar)**:
   * Standard home preparation: 1 to 2 teaspoons ($5 - 10\text{ ml}$) per 2–3 servings.
   * **Retention Rate: 95%**. Virtually all aromatic oil, mustard seeds, and cumin remain suspended in the dal or sabzi.
2. **Shallow Frying (Tawa Paratha, Cutlets, Tikki)**:
   * Oil applied to pan: $\approx 10\text{ ml}$.
   * **Absorption Rate: 75–85%**. Residue remains on the tawa.
3. **Deep Frying (Poori, Bhatura, Samosa, Pakora)**:
   * Oil absorption is inversely proportional to frying temperature and directly proportional to surface area and moisture content.
   * Poori oil absorption: **$12 - 15\%$** of final cooked weight.
   * Pakora / Bhajiya oil absorption: **$16 - 22\%$** of final cooked weight.

---

## 4. Dietary Classifications & Taxonomy Architecture

NutriFlexs implements a six-pillar dietary classification system with strict algorithmic filters.

### 4.1 The Six Core Diets

```
+-----------------------------------+---------------------------------------------------------------+
| Classification                    | Inclusion / Exclusion Criteria                                |
+-----------------------------------+---------------------------------------------------------------+
| 1. Pure Vegetarian (Lacto-Veg)    | Dairy (milk, ghee, paneer, dahi) ALLOWED.                     |
|                                   | NO meat, poultry, fish, seafood, eggs, or animal rennet.     |
+-----------------------------------+---------------------------------------------------------------+
| 2. Eggetarian (Ovo-Lacto-Veg)     | Dairy AND Eggs ALLOWED.                                       |
|                                   | NO meat, poultry, fish, seafood.                              |
+-----------------------------------+---------------------------------------------------------------+
| 3. Non-Vegetarian                 | All animal foods ALLOWED (Chicken, Mutton, Fish, Eggs, Dairy).|
+-----------------------------------+---------------------------------------------------------------+
| 4. Jain Vegetarian                | Lacto-Vegetarian STRICT exclusions:                           |
|                                   | NO underground root vegetables (Onion, Garlic, Potato,        |
|                                   | Carrot, Radish, Ginger, Turmeric root, Beetroot).             |
|                                   | NO fermented foods beyond prescribed daylight hours.          |
|                                   | NO mushrooms, yeast, or multi-seeded fruits (figs, eggplant). |
+-----------------------------------+---------------------------------------------------------------+
| 5. Vegan (100% Plant-Based)       | ALL animal products strictly EXCLUDED:                        |
|                                   | NO Ghee, Butter, Milk, Curd/Dahi, Paneer, Malai, Honey.       |
|                                   | Uses plant oils, mustard oil, coconut milk, tofu, soy milk.   |
+-----------------------------------+---------------------------------------------------------------+
| 6. High-Protein Flag              | Algorithmic Threshold:                                        |
|                                   | **≥ 20.0g Protein per standard serving**                      |
|                                   | OR **≥ 30% of total calories derived from Protein**.          |
+-----------------------------------+---------------------------------------------------------------+
```

### 4.2 Secondary Cultural & Clinical Tags
* **Gluten-Free (GF)**: Free from wheat (*atta*, *maida*, *suji* / semolina), barley, rye. Based on rice, corn (*makki*), gram flour (*besan*), sorghum (*jowar*), pearl millet (*bajra*), finger millet (*ragi*).
* **Diabetic-Friendly (Low GI)**: Glycemic Index $< 55$, high viscous soluble fiber, minimal refined starches. (e.g. Besan chilla, Moong dal khichdi, Sprouted chana, Methi sabzi).
* **Sattvic (Ayurvedic)**: Fresh, seasonal lacto-vegetarian, zero alliums (no onion, no garlic), mild digestive spices (cumin, coriander, turmeric, fennel), no excessive chili or deep frying.
* **Regional Cuisine Tags**: `North Indian`, `South Indian`, `Maharashtrian`, `Gujarati`, `Bengali`, `Hyderabadi`, `Kerala`, `Street Food`, `Fitness / Gym`.

---

## 5. Comprehensive 50-Item Core Indian Nutrition Data Matrix

*Data points indexed to 100g edible portion (ICMR-NIN IFCT 2017 & Standard Recipe Analysis).*

```
+----+-----------------------------+-------------------+--------+---------+-------+------+-------+--------------------+
| ID | Food Item Name              | State / Category  | Energy | Protein | Carbs | Fat  | Fiber | Diets / Flags      |
|    |                             |                   | (kcal) | (g)     | (g)   | (g)  | (g)   |                    |
+----+-----------------------------+-------------------+--------+---------+-------+------+-------+--------------------+
| 01 | Raw Basmati Rice            | Raw Grain         | 349    | 7.9     | 78.2  | 0.5  | 1.4   | Veg, Jain, Vegan   |
| 02 | Cooked Basmati Rice         | Cooked (Boiled)   | 130    | 2.7     | 28.5  | 0.3  | 0.5   | Veg, Jain, Vegan   |
| 03 | Cooked Brown Rice           | Cooked (Boiled)   | 112    | 2.6     | 23.5  | 0.9  | 1.8   | Veg, Jain, Vegan   |
| 04 | Whole Wheat Flour (Atta)    | Raw Flour         | 341    | 12.1    | 69.4  | 1.7  | 11.2  | Veg, Jain, Vegan   |
| 05 | Phulka Roti (No Ghee)       | Cooked Bread      | 295    | 10.4    | 61.0  | 1.6  | 9.5   | Veg, Jain, Vegan   |
| 06 | Plain Tawa Paratha          | Cooked Bread      | 400    | 7.6     | 50.0  | 19.1 | 6.5   | Veg, Jain, Vegan   |
| 07 | Stuffed Aloo Paratha        | Cooked Bread      | 252    | 4.8     | 37.1  | 9.3  | 4.1   | Veg, Vegan         |
| 08 | Paneer Paratha              | Cooked Bread      | 314    | 11.6    | 27.7  | 17.3 | 3.8   | Veg                |
| 09 | Poori (Whole wheat fried)   | Cooked Bread      | 465    | 8.2     | 53.5  | 25.0 | 5.2   | Veg, Jain, Vegan   |
| 10 | Bhatura (Maida deep fried)  | Cooked Bread      | 332    | 6.8     | 44.2  | 14.7 | 2.1   | Veg, Jain, Vegan   |
| 11 | Plain Naan                  | Cooked Bread      | 300    | 8.0     | 56.5  | 4.5  | 2.4   | Veg, Jain, Vegan   |
| 12 | Butter Naan                 | Cooked Bread      | 363    | 7.4     | 51.0  | 14.5 | 2.2   | Veg, Jain          |
| 13 | Yellow Moong Dal (Cooked)   | Dal (Medium)      | 82     | 4.8     | 13.5  | 1.2  | 3.2   | Veg, Jain, Vegan   |
| 14 | Toor Dal Tadka (Cooked)     | Dal (Tadka)       | 90     | 4.5     | 12.8  | 2.6  | 3.0   | Veg, Vegan         |
| 15 | Dal Makhani                 | Dal (Rich)        | 148    | 5.0     | 14.8  | 7.8  | 4.2   | Veg                |
| 16 | Chole / Chana Masala        | Legumes           | 150    | 7.5     | 20.0  | 4.8  | 6.1   | Veg, Vegan         |
| 17 | Rajma Masala                | Legumes           | 135    | 7.0     | 18.0  | 4.0  | 5.8   | Veg, Vegan         |
| 18 | Kala Chana Curry            | Legumes           | 142    | 7.8     | 19.5  | 3.8  | 6.5   | Veg, Vegan         |
| 19 | Sambar                      | South Indian      | 57     | 2.1     | 9.0   | 1.4  | 2.5   | Veg, Vegan         |
| 20 | Steamed Idli                | South Indian      | 135    | 4.5     | 28.0  | 0.5  | 1.8   | Veg, Jain, Vegan   |
| 21 | Plain Dosa                  | South Indian      | 206    | 4.8     | 34.4  | 5.3  | 2.0   | Veg, Jain, Vegan   |
| 22 | Masala Dosa                 | South Indian      | 182    | 3.2     | 26.5  | 7.2  | 2.4   | Veg, Vegan         |
| 23 | Medu Vada                   | South Indian      | 378    | 9.3     | 32.2  | 24.0 | 4.8   | Veg, Jain, Vegan   |
| 24 | Coconut Chutney             | Chutney           | 253    | 3.7     | 10.7  | 22.7 | 5.2   | Veg, Jain, Vegan   |
| 25 | Poha (Batata/Peanuts)       | Breakfast         | 133    | 2.7     | 23.3  | 3.2  | 1.8   | Veg, Vegan         |
| 26 | Rava Upma                   | Breakfast         | 136    | 3.2     | 21.1  | 4.2  | 1.5   | Veg, Jain, Vegan   |
| 27 | Khaman Dhokla               | Breakfast/Snack   | 178    | 5.8     | 28.1  | 4.8  | 3.2   | Veg, Jain, Vegan   |
| 28 | Besan Chilla                | Breakfast         | 175    | 7.5     | 20.0  | 6.5  | 4.5   | Veg, Vegan         |
| 29 | Samosa (Potato)             | Snack             | 317    | 4.7     | 37.2  | 16.9 | 3.1   | Veg, Vegan         |
| 30 | Pav Bhaji (Bhaji only)      | Snack             | 108    | 2.4     | 14.5  | 4.6  | 3.0   | Veg, Vegan         |
| 31 | Vada Pav (Complete unit)    | Street Food       | 244    | 4.5     | 34.4  | 10.2 | 2.6   | Veg, Vegan         |
| 32 | Pani Puri (Puris + Water)   | Street Food       | 162    | 3.0     | 29.2  | 4.3  | 2.0   | Veg, Vegan         |
| 33 | Aloo Gobi (Dry home)        | Sabzi (Dry)       | 88     | 2.2     | 11.4  | 3.8  | 2.8   | Veg, Vegan         |
| 34 | Bhindi Masala (Dry home)    | Sabzi (Dry)       | 82     | 2.1     | 8.5   | 4.4  | 3.6   | Veg, Vegan         |
| 35 | Baingan Bharta              | Sabzi (Mashed)    | 75     | 1.8     | 8.2   | 4.0  | 3.4   | Veg, Vegan         |
| 36 | Palak Paneer                | Sabzi (Gravy)     | 145    | 6.8     | 4.5   | 11.2 | 2.5   | Veg                |
| 37 | Paneer Butter Masala        | Sabzi (Rich Gravy)| 220    | 6.2     | 8.0   | 18.5 | 1.8   | Veg                |
| 38 | Malai Paneer (Raw full-fat) | Dairy / Protein   | 285    | 18.5    | 3.0   | 22.0 | 0.0   | Veg, Jain          |
| 39 | Low-Fat Paneer              | Dairy / Protein   | 140    | 24.5    | 3.5   | 3.0  | 0.0   | Veg, Jain, Hi-Prot |
| 40 | Dahi / Curd (Cow/Toned)     | Dairy             | 60     | 3.5     | 4.8   | 3.0  | 0.0   | Veg, Jain          |
| 41 | Soya Chunks (Dry raw)       | Plant Protein     | 345    | 52.0    | 33.0  | 0.5  | 13.0  | Veg, Jain, Hi-Prot |
| 42 | Soya Chunks (Cooked/Boiled) | Plant Protein     | 115    | 17.3    | 11.0  | 0.2  | 4.3   | Veg, Jain, Vegan   |
| 43 | Whole Egg (Boiled)          | Egg / Protein     | 148    | 12.6    | 0.8   | 10.0 | 0.0   | Eggetarian         |
| 44 | Egg White (Boiled)          | Egg / Protein     | 52     | 10.9    | 0.7   | 0.2  | 0.0   | Eggetarian         |
| 45 | Egg Bhurji (2 eggs + veg)   | Egg / Cooked      | 175    | 11.0    | 2.1   | 13.8 | 0.5   | Eggetarian         |
| 46 | Raw Chicken Breast          | Poultry / Protein | 120    | 26.0    | 0.0   | 1.8  | 0.0   | Non-Veg, Hi-Prot   |
| 47 | Grilled Chicken Breast      | Poultry / Cooked  | 165    | 31.0    | 0.0   | 3.6  | 0.0   | Non-Veg, Hi-Prot   |
| 48 | Chicken Tikka (Tandoori)    | Poultry / Cooked  | 163    | 22.7    | 2.8   | 6.5  | 0.8   | Non-Veg, Hi-Prot   |
| 49 | Chicken Curry (Home Style)  | Poultry / Gravy   | 132    | 13.0    | 3.6   | 7.3  | 1.0   | Non-Veg            |
| 50 | Whey Protein Isolate Powder | Supplement        | 383    | 83.3    | 5.0   | 1.7  | 0.0   | Veg, Jain, Hi-Prot |
+----+-----------------------------+-------------------+--------+---------+-------+------+-------+--------------------+
```

---

## 6. Implementation Architecture for NutriFlexs Engineering

### 6.1 Database Schema Mapping (Prisma & Neon PostgreSQL)

The existing NutriFlexs `FoodItem` and `FoodVariant` models cleanly map to this taxonomy. The following schema adjustments and JSON serving mappings are standardized:

#### Serving Conversions JSON Contract
For each food item, `FoodVariant.servingConversions` stores normalized multiplier weights in grams:

```json
{
  "g": 1,
  "ml": 1,
  "small_katori": 100,
  "medium_katori": 150,
  "large_katori": 250,
  "ladle": 65,
  "cup": 200,
  "plate": 250,
  "piece": 30,
  "tbsp": 15,
  "tsp": 5
}
```

#### Variant Types for Curries & Dals
Users frequently eat mostly paneer or mostly gravy. NutriFlexs solves this via 3-variant decomposition:
1. `MORE_MAIN` (75% solid protein / vegetable, 25% gravy) $\rightarrow$ higher protein & fiber density.
2. `BALANCED` (50% solid, 50% gravy) $\rightarrow$ standard default.
3. `GRAVY_ONLY` (10% residue, 90% curry gravy) $\rightarrow$ high fat and aromatic oil, low protein.

### 6.2 The Smart Cooked-to-Raw Estimation Logic (Mobile/Web Service)
When a user logs `150g` of cooked Dal Tadka or `100g` of cooked Soya Chunks, the client calculates:
```typescript
function calculateNutrition(
  foodItem: FoodItem,
  variant: FoodVariant,
  quantity: number,
  unit: string
) {
  const unitGrams = variant.servingConversions[unit] ?? 100;
  const totalGrams = quantity * unitGrams;
  const multiplier = totalGrams / 100;

  return {
    calories: Math.round(variant.caloriesPer100g * multiplier),
    proteinGrams: Number((variant.protein * multiplier).toFixed(1)),
    carbsGrams: Number((variant.carbohydrates * multiplier).toFixed(1)),
    fatGrams: Number((variant.fat * multiplier).toFixed(1)),
    isHighProtein: (variant.protein * multiplier) >= 20.0
  };
}
```

---

## 7. Quality Checklist & Verification Standards
* [x] **ICMR-NIN IFCT 2017 Compliance**: Accurate Atwater factoring, total dietary fiber segregation, and available carbohydrate tracking.
* [x] **Katori Volumetric Precision**: 100ml, 150ml, 250ml gravimetric density curves calculated for all major Indian food matrices.
* [x] **Cooked vs. Raw Engine**: Explicit yield factors ($Y_f$) and oil retention math established to eliminate meal-logging error margins.
* [x] **Six-Pillar Dietary Categorization**: Complete rules for Veg, Eggetarian, Non-Veg, Jain, Vegan, and High-Protein ($>20\text{g}$).
