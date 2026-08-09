import { Text, TextInput, View, Button } from 'react-native';
import { AuthForm } from '../components/AuthForm';

export function LoginScreen() {
  const handleLogin = () => {
    console.log('Login pressed');
  };

  return (
    <View
      style={{
        flex: 1,
        justifyContent: 'center',
        padding: 20,
      }}
    >
      <AuthForm>
        <Text
          style={{
            fontSize: 28,
            fontWeight: 'bold',
            marginBottom: 20,
          }}
        >
          Login
        </Text>

        <TextInput
          placeholder="Email"
          keyboardType="email-address"
          style={{
            borderWidth: 1,
            padding: 12,
            marginBottom: 12,
            borderRadius: 8,
          }}
        />

        <TextInput
          placeholder="Password"
          secureTextEntry
          style={{
            borderWidth: 1,
            padding: 12,
            marginBottom: 20,
            borderRadius: 8,
          }}
        />

        <Button title="Login" onPress={handleLogin} />
      </AuthForm>
    </View>
  );
}
