// Client-safe: what a homeowner can say their job is, and the words that match it to a pro's services.
export const SHOW_KINDS = [
  { slug: "roofing", label: "Roof", match: /roof|gutter/i },
  { slug: "hvac", label: "Heat or air", match: /hvac|heat|air condition|furnace|cooling/i },
  { slug: "plumbing", label: "Plumbing", match: /plumb|drain|septic|water heater/i },
  { slug: "electrical", label: "Electrical", match: /electric/i },
  { slug: "water", label: "Water damage", match: /water damage|restoration|mitigation/i },
  { slug: "yard", label: "Yard or trees", match: /landscap|lawn|tree|mow/i },
  { slug: "paving", label: "Driveway or concrete", match: /pav|asphalt|concrete|driveway/i },
  { slug: "fence", label: "Fence or deck", match: /fenc|deck/i },
  { slug: "washing", label: "Pressure washing", match: /pressure wash|power wash|soft wash/i },
  { slug: "other", label: "Not sure", match: null },
] as const;
export const showKind = (slug: string) => SHOW_KINDS.find((k) => k.slug === slug);
