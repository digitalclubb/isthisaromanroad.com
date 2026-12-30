/**
 * The names behind the homepage's list of links, apart from stories.ts so the
 * first load doesn't carry the prose. A server load would do the same job, but
 * then opening the homepage from a road page needs a data request, which fails
 * offline. The smoke test checks this against STORIES.
 */
export const ROAD_LIST = [
	{ key: "watling-street", name: "Watling Street", british: true },
	{ key: "ermine-street", name: "Ermine Street", british: true },
	{ key: "fosse-way", name: "Fosse Way", british: true },
	{ key: "stane-street", name: "Stane Street", british: true },
	{ key: "akeman-street", name: "Akeman Street", british: true },
	{ key: "dere-street", name: "Dere Street", british: true },
	{ key: "peddars-way", name: "Peddars Way", british: true },
	{ key: "via-devana", name: "Via Devana", british: true },
	{ key: "sarn-helen", name: "Sarn Helen", british: true },
	{ key: "stanegate", name: "Stanegate", british: true },
	{ key: "king-street", name: "King Street", british: true },
	{ key: "pye-road", name: "Pye Road", british: true },
	{ key: "devils-highway", name: "The Devil’s Highway", british: true },
	{ key: "ackling-dyke", name: "Ackling Dyke", british: true },
	{ key: "stone-street", name: "Stone Street", british: true },
	{ key: "ryknild-street", name: "Ryknild Street", british: true },
	{ key: "maiden-way", name: "Maiden Way", british: true },
	{ key: "devils-causeway", name: "The Devil’s Causeway", british: true },
	{ key: "high-street", name: "High Street", british: true },
	{ key: "icknield-way", name: "Icknield Way", british: true },
	{ key: "military-way", name: "The Military Way", british: true },
	{ key: "stainmore-pass", name: "Stainmore Pass road", british: true },
	{ key: "via-appia", name: "Via Appia", british: false },
	{ key: "via-egnatia", name: "Via Egnatia", british: false },
	{ key: "via-domitia", name: "Via Domitia", british: false },
	{ key: "via-aurelia", name: "Via Aurelia", british: false },
	{ key: "via-flaminia", name: "Via Flaminia", british: false },
	{ key: "via-claudia-augusta", name: "Via Claudia Augusta", british: false },
	{ key: "via-traiana", name: "Via Traiana", british: false },
	{ key: "via-belgica", name: "Via Belgica", british: false },
	{ key: "via-nova-traiana", name: "Via Nova Traiana", british: false },
	{ key: "via-sebaste", name: "Via Sebaste", british: false },
];
