import BeforeAfter from "@/components/BeforeAfter";

export default function FinishedWork({ items }: { items: { id: string; before: boolean; title: string }[] }) {
  if (!items.length) return null;
  return (
    <>
      <h2 style={{ fontSize: 20, marginTop: 8 }}>Finished work</h2>
      <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", marginBottom: 28 }}>
        {items.map((j) => <BeforeAfter key={j.id} id={j.id} before={j.before} title={j.title} />)}
      </div>
    </>
  );
}
