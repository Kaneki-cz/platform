/** Where the app keeps the sign-in token and small settings. On the phone
 * this is expo-secure-store (Android Keystore); secureStore.web.ts swaps in
 * the browser's storage for the local web preview, where expo-secure-store
 * does nothing. */
export { deleteItemAsync, getItemAsync, setItemAsync } from 'expo-secure-store';
