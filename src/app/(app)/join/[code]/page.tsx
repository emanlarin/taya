import { JoinForm } from "@/components/join-form";
import { Logo } from "@/components/ui";

export const metadata = { title: "Sumali sa grupo" };

export default function JoinPage({ params }: { params: { code: string } }) {
  const code = decodeURIComponent(params.code).slice(0, 16);
  return (
    <div className="mx-auto max-w-md pt-6">
      <div className="card overflow-hidden">
        <div className="banig px-6 py-8 text-ivory">
          <Logo light />
          <h1 className="mt-5 font-display text-2xl font-extrabold">May nag-imbita sa iyo!</h1>
          <p className="mt-1 text-sm text-ivory/80">I-confirm ang code para sumali sa grupo.</p>
        </div>
        <div className="p-6">
          <JoinForm defaultCode={code} />
        </div>
      </div>
    </div>
  );
}
