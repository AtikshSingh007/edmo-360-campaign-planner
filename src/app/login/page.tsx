import { isOidcConfigured } from '@/auth';
import { LoginForm } from '@/components/LoginForm';
import { isDemoLoginEnabled } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default function LoginPage() {
  return (
    <LoginForm
      allowDemoLogin={isDemoLoginEnabled()}
      oidcEnabled={isOidcConfigured()}
    />
  );
}
