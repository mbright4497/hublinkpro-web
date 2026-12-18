// Example pictures for the private claim preview. They are AI-made stand-ins for the kind of work a
// trade does, always shown with an "Example" label, never as the business's own jobs.
const FOLDERS: Record<string, string> = {
  "Home Services": "home",
  "Construction & Trades": "construction",
  "Food & Dining": "food",
  "Medical & Wellness": "medical",
  "Beauty & Fitness": "beauty",
  "Auto & Transport": "auto",
  "Financial & Insurance": "financial",
  "Legal & Professional": "legal",
  "Real Estate": "realestate",
  "Family, Pets & Education": "pets",
  "Events & Entertainment": "events",
  "Tech & Business": "tech",
};

export type ExampleSet = { commercial: string; work: [string, string] };

export function exampleSet(category: string | null): ExampleSet | null {
  const dir = category ? FOLDERS[category] : undefined;
  if (!dir) return null;
  const base = `/examples/${dir}`;
  return { commercial: `${base}/commercial.jpg`, work: [`${base}/work-1.jpg`, `${base}/work-2.jpg`] };
}
