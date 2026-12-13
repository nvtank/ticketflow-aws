import { EventOperations } from '@/components/operations/event-operations';
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EventOperations id={id} admin />;
}
