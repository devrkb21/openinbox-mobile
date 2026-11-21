// Accounts and their tokens live in the phone's secure storage (Android Keystore, iOS Keychain).
// Each token is stored under its own key, apart from the account list.
import * as SecureStore from 'expo-secure-store';

export const secureGet = (key: string) => SecureStore.getItemAsync(key);
export const secureSet = (key: string, value: string) => SecureStore.setItemAsync(key, value);
export const secureDelete = (key: string) => SecureStore.deleteItemAsync(key);
