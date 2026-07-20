import type { ReactNode } from 'react';
import { View } from 'react-native';

interface AuthFormProps {
  readonly children: ReactNode;
}

export function AuthForm({ children }: AuthFormProps) {
  return <View>{children}</View>;
}
