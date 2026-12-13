import { UserRole } from '@tixflow/shared';
import { AuthGate } from '@/components/auth/auth-gate';
import { AccountNavigation } from '@/components/layout/account-navigation';
import { Refunds } from '@/components/operations/refunds';
export default function Page() {
  return (
    <AuthGate roles={[UserRole.CUSTOMER]} embedded>
      <div className="container max-w-3xl space-y-6 py-10">
        <AccountNavigation />
        <h1 className="text-3xl font-bold">Hoàn tiền của tôi</h1>
        <Refunds />
      </div>
    </AuthGate>
  );
}
