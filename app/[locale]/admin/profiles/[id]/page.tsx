import { ProfileEditor } from "@/components/admin/ProfileEditor";

export default async function ProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProfileEditor id={id} />;
}
