# NutriFlexs Mobile Maestro Smoke Tests

End-to-end automated UI smoke flows for mobile app acceptance testing.

## Prerequisites
- Install Maestro CLI: `curl -Ls "https://get.maestro.mobile.dev" | bash`
- iOS Simulator (`open -a Simulator`) or Android Emulator running.
- Build the development build or run Expo local server:
  ```bash
  cd mobile
  npx expo run:ios # or npx expo run:android
  ```

## Running Smoke Flows

1. **User Authentication Flow**:
   ```bash
   maestro test .maestro/login-smoke.yaml
   ```

2. **Browse Menu, Add to Cart, Select Slot & Verify Bill**:
   ```bash
   maestro test .maestro/order-to-cart-smoke.yaml
   ```

3. **Track Health Tab & Food Logging Flow**:
   ```bash
   maestro test .maestro/food-log-smoke.yaml
   ```

4. **Run All Flows in Suite**:
   ```bash
   maestro test .maestro/
   ```
