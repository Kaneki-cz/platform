/** Web-only stand-in for secureStore.ts: the app ships for Android only, and
 * the browser is just the developer's local preview, where expo-secure-store
 * has no implementation and nothing could stay signed in. */
export async function getItemAsync(key: string): Promise<string | null> {
  return localStorage.getItem(key);
}

export async function setItemAsync(key: string, value: string): Promise<void> {
  localStorage.setItem(key, value);
}

export async function deleteItemAsync(key: string): Promise<void> {
  localStorage.removeItem(key);
}
