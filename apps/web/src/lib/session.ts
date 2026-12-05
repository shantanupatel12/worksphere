const ACCESS_TOKEN_KEY = "worksphere.accessToken";
const REFRESH_TOKEN_KEY = "worksphere.refreshToken";
const ACTIVE_ORG_KEY = "worksphere.activeOrgId";

export interface StoredTokens {
  accessToken: string;
  refreshToken: string;
}

const memoryStore = new Map<string, string>();

function getStorage(): Pick<Storage, "getItem" | "setItem" | "removeItem"> {
  if (typeof window !== "undefined" && typeof window.sessionStorage !== "undefined") {
    return window.sessionStorage;
  }
  return {
    getItem: (key) => memoryStore.get(key) ?? null,
    setItem: (key, value) => {
      memoryStore.set(key, value);
    },
    removeItem: (key) => {
      memoryStore.delete(key);
    },
  };
}

export function getStoredTokens(): StoredTokens | null {
  const storage = getStorage();
  const accessToken = storage.getItem(ACCESS_TOKEN_KEY);
  const refreshToken = storage.getItem(REFRESH_TOKEN_KEY);
  if (!accessToken || !refreshToken) {
    return null;
  }
  return { accessToken, refreshToken };
}

export function setStoredTokens(tokens: StoredTokens): void {
  const storage = getStorage();
  storage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken);
  storage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken);
}

export function clearStoredTokens(): void {
  const storage = getStorage();
  storage.removeItem(ACCESS_TOKEN_KEY);
  storage.removeItem(REFRESH_TOKEN_KEY);
  storage.removeItem(ACTIVE_ORG_KEY);
}

export function getStoredActiveOrgId(): string | null {
  return getStorage().getItem(ACTIVE_ORG_KEY);
}

export function setStoredActiveOrgId(orgId: string | null): void {
  const storage = getStorage();
  if (orgId) {
    storage.setItem(ACTIVE_ORG_KEY, orgId);
  } else {
    storage.removeItem(ACTIVE_ORG_KEY);
  }
}
