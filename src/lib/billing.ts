import { Purchases, LOG_LEVEL } from '@revenuecat/purchases-capacitor';
import type { PurchasesPackage, CustomerInfo } from '@revenuecat/purchases-capacitor';
import { Capacitor } from '@capacitor/core';

// Replace these with your actual RevenueCat Public API Keys
export const REVENUECAT_APPLE_KEY = "appl_your_apple_api_key_here";
export const REVENUECAT_GOOGLE_KEY = "goog_your_google_api_key_here";
export const ENTITLEMENT_ID = "premium";

export async function setupBilling(userId?: string) {
  if (Capacitor.getPlatform() === 'web') {
    console.warn("Native billing is not supported on the web platform.");
    return;
  }

  try {
    await Purchases.setLogLevel({ level: LOG_LEVEL.DEBUG });

    const apiKey = Capacitor.getPlatform() === 'ios' ? REVENUECAT_APPLE_KEY : REVENUECAT_GOOGLE_KEY;
    
    if (userId) {
      await Purchases.configure({ apiKey, appUserID: userId });
    } else {
      await Purchases.configure({ apiKey });
    }
    
    console.log("RevenueCat configured successfully.");
  } catch (e) {
    console.error("Failed to configure RevenueCat:", e);
  }
}

export async function getOfferings() {
  if (Capacitor.getPlatform() === 'web') return null;
  try {
    const offerings = await Purchases.getOfferings();
    return offerings.current ?? null;
  } catch (e) {
    console.error("Error fetching offerings:", e);
    return null;
  }
}

export async function purchasePackage(pkg: PurchasesPackage): Promise<CustomerInfo | null> {
  if (Capacitor.getPlatform() === 'web') {
    throw new Error("Native purchases are not supported on the web.");
  }
  try {
    const { customerInfo } = await Purchases.purchasePackage({ aPackage: pkg });
    return customerInfo;
  } catch (e: any) {
    if (e.code === 'PURCHASE_CANCELLED' || e.userCancelled) {
      console.log("User cancelled the purchase");
      return null;
    }
    console.error("Error purchasing package", e);
    throw e;
  }
}

export async function restorePurchases(): Promise<CustomerInfo | null> {
  if (Capacitor.getPlatform() === 'web') {
    throw new Error("Cannot restore native purchases on the web.");
  }
  try {
    const { customerInfo } = await Purchases.restorePurchases();
    return customerInfo;
  } catch (e) {
    console.error("Error restoring purchases", e);
    throw e;
  }
}

export async function checkPremiumStatus(): Promise<{ isPremium: boolean, subscriptionType?: string }> {
  if (Capacitor.getPlatform() === 'web') {
    return { isPremium: false }; 
  }
  try {
    const { customerInfo } = await Purchases.getCustomerInfo();
    const entitlement = customerInfo.entitlements.active[ENTITLEMENT_ID];
    if (entitlement) {
      return { 
        isPremium: true,
        subscriptionType: entitlement.productIdentifier // Or logic based on offering
      };
    }
    return { isPremium: false };
  } catch (e) {
    console.error("Error checking premium status", e);
    return { isPremium: false };
  }
}
