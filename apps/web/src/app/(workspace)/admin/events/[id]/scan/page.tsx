import { StaffScanner } from '@/components/staff/staff-scanner';
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <StaffScanner eventId={id} />;
}
