// The Rourkela Steel Plant route, in the order the camera visits it.
export const STAGES = [
  {
    short: "Raw material",
    title: "Raw material yard",
    detail: "Iron ore, coking coal and limestone are stacked, blended and sent up the conveyor to the furnace top.",
  },
  {
    short: "Blast furnace",
    title: "Blast furnace",
    detail: "Hot blast through the tuyeres melts the burden; liquid iron is tapped from the hearth at about 1,450 °C.",
  },
  {
    short: "Torpedo ladle",
    title: "Torpedo ladle car",
    detail: "Hot metal travels by rail in refractory-lined torpedo ladles to the steel melting shop.",
  },
  {
    short: "SMS-2",
    title: "SMS-2 · LD converter",
    detail: "Oxygen is blown into the hot metal to burn off carbon. RSP was the first plant in India to use the LD process.",
  },
  {
    short: "Caster",
    title: "Continuous casting",
    detail: "Ladle to tundish to mould: liquid steel solidifies into an endless glowing strand.",
  },
  {
    short: "Slab cutting",
    title: "Slab cutting",
    detail: "Gas torches ride along with the moving strand and cut it into slabs for the rolling mills.",
  },
  {
    short: "Plate mill",
    title: "Plate mill",
    detail: "A reversing stand rolls each reheated slab back and forth until it becomes heavy plate.",
  },
  {
    short: "Strip mill",
    title: "Hot strip mill",
    detail: "Finishing stands squeeze the slab into thin strip, water-cooled on the run-out table and wound into coils.",
  },
] as const;
