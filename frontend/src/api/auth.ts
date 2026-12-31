import { apiClient } from './client';
import type { AuthResponse, LoginRequest, RegisterRequest, User } from './types';

export const authApi = {
  register: (body: RegisterRequest) => apiClient.post<AuthResponse>('/api/auth/register', body).then((r) => r.data),
  login: (body: LoginRequest) => apiClient.post<AuthResponse>('/api/auth/login', body).then((r) => r.data),
  me: () => apiClient.get<User>('/api/auth/me').then((r) => r.data),
};
