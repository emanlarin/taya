import { JoinForm } from "@/components/join-form";
import { Art } from "@/components/brand";

export const metadata = { title: "Join a group" };

export default function JoinPage({ params }: { params: { code: string } }) {
  const code = decodeURIComponent(params.code).slice(0, 16);
  return (
    <div className="mx-auto max-w-md pt-6">
      <div className="card overflow-hidden">
        <div className="surface-brand px-6 py-8 text-ivory">
          <Art name="group" className="mx-auto w-48 text-gold-300" />
          <h1 className="mt-5 font-display text-2xl font-extrabold">You've been invited!</h1>
          <p className="mt-1 text-sm text-ivory/80">Confirm the code to join the group.</p>
        </div>
        <div className="p-6">
          <JoinForm defaultCode={code} />
        </div>
      </div>
    </div>
  );
}
