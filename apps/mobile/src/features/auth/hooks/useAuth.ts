export function useAuth() {
  return {
    user: null,
    isLoading: false,
    login: async () => {},
    logout: () => {},
  };
}
