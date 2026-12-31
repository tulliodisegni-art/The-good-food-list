// Accueil Cozy Spots : une ville à la fois (photo d'ambiance), plaques d'arrondissement ou de quartier,
// « Une envie ? » en texte libre, cuisines, régimes. Onglet Précieuses = même page en noir et or.
const GF = { city: store.get("gfCity", "paris"), prec: false, list: null };
const GF_CITIES = [
  { id: "paris", name: "Paris", kick: "Ce soir à Paris", zoneTitle: "Par arrondissement" },
  { id: "ny", name: "New York", kick: "Ce soir à New York", zoneTitle: "Par quartier" },
  { id: "tlv", name: "Tel-Aviv", kick: "Ce soir à Tel-Aviv", zoneTitle: "Par quartier" },
  { id: "jer", name: "Jérusalem", kick: "Ce soir à Jérusalem", zoneTitle: "Par quartier" },
];
// Villes en pause pour le lancement (choix de Tullio, 17/12/2026) : Tel-Aviv et Jérusalem (et leurs villes voisines)
// ne s'affichent pas. Leurs adresses restent dans data/places.json : pour les remettre, vider cette liste.
// Le propriétaire, lui, les voit toujours (choix de Tullio 25/12 : « pour moi, je les veux ») ; personne d'autre, compte
// de revue Apple / Google compris.
const GF_PAUSE = new Set(["tlv", "jer"]);
const gfPauseOn = () => !(typeof isOwner === "function" && isOwner());
const gfPaused = (p) => gfPauseOn() && GF_PAUSE.has(gfCityOf(p));
const GF_CREDIT = { paris: "Photo NonOmnisMoriar, CC BY-SA 3.0", ny: "Photo King of Hearts, CC BY-SA 4.0", tlv: "Photo Shaulinb, CC BY-SA 3.0", jer: "Photo Radosław Botev, CC BY 3.0", nuit: "Photo Pierre Blaché, CC0" };
const GF_PAL = ["#1d3b78", "#2c7a4b", "#c23b3b", "#d0782a", "#7a4ea3", "#0f7c8a", "#a86a1f", "#b03a6f"];
const GF_OUT = { "Resto festif": "Restos festifs", "Soirée": "Soirées", "Rooftop": "Rooftops", "Boire un verre": "Bars", "Stand-up": "Stand-up", "Activité": "Activités", "Salon de thé": "Salons de thé", "Café": "Cafés", "À tester": "À tester" };
const GF_SUDOUEST = /\b(cuisine|specialites?|resto|restaurant|plats?|table|gastronomie)s?( typique)?( du)? sud[ -]ouest\b/;
const GF_JARDIN = /\bjardins?\b|\bcour\b|\bpatio|terrasse ombragee|verdoy/;
const GF_SANS_RESA = /\b(?:sans|pas (?:de|d[' ’]|besoin de)|non) ?reserv/;
const GF_CONCEPTS = [
  { w: /chaleur|cosy|cocoon|convivial|reconfort|gourmand|genereu|copieu|comfort|familial|maison/, label: "chaleureux & gourmand", cat: /Français|Italien|Oriental|Burger|Coréen|Africain|Street|Libanais|Grec|Argentin|Polonais|Russe/, txt: /chaleur|famil|genereu|gourmand|reconfort|bistrot|maison|institution|copieu|cantine/ },
  { w: /\bleger|healthy|\bsain\b|\bfrais\b|fraich|equilibr/, label: "léger & frais", cat: /Japonais|Vegan|Poisson|Israélien|Brunch|Grec|Vietnam|Libanais/, txt: /\bfrais|\bleger|\bvege|vegan|poisson|salade/ },
  // Romantique : seulement les lieux dont le résumé le dit (avant, tout lieu un peu cher sortait, même un comedy club).
  { w: /romanti|\bdate\b|amoureu|intime|intimiste|en couple|tete a tete|saint.valentin|\brdv\b|\brencar[dt]\b|rendez.?vous/, label: "romantique", no: /Stand-up|Soirée|Activité|Street|Burger|Fast/, txt: /romanti|intimi|tamis|amoureu|tete a tete|bougie|chandelle|\bdate\b|feutre|\bcosy\b/ },
  // Régimes et allergies : seulement les fiches qui le disent (sinon gfWish écrit « pas encore indiqué »).
  { w: /\bvegans?\b|vegetalien/, label: "vegan", must: 1, diete: 1, test: (p) => /vegan|vegetalien/.test(gfDit(p)) },
  { w: /\bvege|vegetari|veggie/, label: "végétarien", must: 1, diete: 1, test: (p) => GF_VEGE.test(gfDit(p)) },
  { w: /gluten|c(oe|œ)liaque/, label: "sans gluten", must: 1, diete: 1, test: (p) => /sans gluten|gluten.free/.test(gfDit(p)) },
  { w: /lactose/, label: "sans lactose", must: 1, diete: 1, test: (p) => /sans lactose|lactose.free/.test(gfDit(p)) },
  { w: /\bbieres?\b|brasserie artisanale|micro.?brasserie/, label: "bière", must: 1, test: (p) => /\bbieres?\b|\bbeers?\b|\bpub\b|brasserie artisanale|microbrasserie|brassage/.test(gfDit(p)) },
  { w: /musiques? live|live music|musique en (live|direct)|\bconcerts?\b/, label: "musique live", must: 1, test: (p) => /\bconcerts?\b|musiques? live|live music|musique en direct|\bmusiciens?\b|piano.?bar|\bjazzy?\b|\blive\b/.test(gfDit(p)) },
  { w: /\bjazzy?\b/, label: "jazz", must: 1, test: (p) => /\bjazzy?\b/.test(gfDit(p)) },
  { w: /boulanger/, label: "boulangerie", must: 1, test: (p) => /boulang|bakery/.test(gfDit(p)) },
  { w: /\bglaces?\b|glacier|gelato/, label: "glace", cat: /Glacier/, txt: /\bglaces?\b|gelato|sorbet/ },
  // Une activité précise (« bowling ») : seulement les lieux qui en parlent ; sinon toutes les activités.
  { w: /bowling/, label: "bowling", txt: /bowling/ }, { w: /karaoke/, label: "karaoké", txt: /karaoke/ }, { w: /escape/, label: "escape game", txt: /escape/ },
  { w: /billard/, label: "billard", txt: /billard/ }, { w: /cinema/, label: "cinéma", txt: /cinema/ }, { w: /musee|\bexpo|\bgaleries? d.art\b/, label: "musée & expo", txt: /musee|museum|\bexpo|galerie d.art/ },
  { w: /realite virtuelle|\bvr\b/, label: "réalité virtuelle", txt: /realite virtuelle|\bvr\b/ },
  { w: /laser ?game/, label: "laser game", txt: /laser ?game/ }, { w: /karting/, label: "karting", txt: /karting/ }, { w: /patinoire|patin a glace/, label: "patinoire", txt: /patinoire|patin a glace/ },
  { w: /paintball/, label: "paintball", txt: /paintball/ }, { w: /mini.?golf/, label: "mini-golf", txt: /mini.?golf/ }, { w: /accrobranche/, label: "accrobranche", txt: /accrobranche/ },
  // Les parcs d'attractions (loin de Paris) : devant seulement quand on les demande.
  { w: /\bparcs? d.attractions?\b|\bdisney|parc asterix/, label: "parc d'attractions", must: 1, sortie: 1, test: (p) => gfParc(p) },
  // « bar caché », « bar secret », « speakeasy » : une entrée cachée, pas le restaurant qui s'appelle « Caché ».
  { w: /speakeasy|\b(bars?|cocktails?|verres?|boire|pubs?)\b.*\b(cache|secret)e?s?\b|\b(cache|secret)e?s?\b.*\b(bars?|cocktails?|verres?|boire)\b/, label: "bar caché", must: 1, cache: 1,
    test: (p) => gfCache(p) && !/(terrasse|jardin) cache/.test(gfDit(p)) && (/Bar|verre|Soirée|Rooftop|Tapas/.test(gfKind(p)) || !!GF_ENVIES.find((f) => f.id === "e:verre").test(p)) },
  { w: /\b(restos?|restaurants?|endroits?|lieux?|adresses?|jardins?|terrasses?|spots?|diner|dejeuner)\b.*\b(cache|secret)e?s?\b/, label: "adresse cachée", must: 1, cache: 1, test: (p) => gfCache(p) },
  // « réserver » : les adresses qui ont un lien de réservation. « avec enfants » : seulement si un texte (résumé, avis) le dit.
  { w: GF_SANS_RESA, label: "sans réservation", must: 1, test: (p) => p.resa === "sans" },
  { w: /24 ?h(?:eures?)?(?: ?(?:\/|sur) ?24)?(?![a-z0-9])/, label: "ouvert 24h/24", must: 1, test: (p) => hasOh(p) && p.oh.every((d) => ohSpans(d).reduce((s, [a, e]) => s + e - a, 0) >= 1430) },
  { w: /^(?!.*(?:sans|pas (?:de|d[' ’]|besoin de)) ?reserv).*reserv/, label: "réservation en ligne", test: (p) => !!p.booking },
  { w: /\benfants?\b|\bados?\b|\badolescente?s?\b|\bkids?\b|en famille|\bbebes?\b|\bgosses?\b|\bgamins?\b|\b(les|nos|des|aux) petits\b(?! (prix|dej|plats|budgets))/, label: "enfants / famille", txt: /enfant|famil|chaises? hautes?|\bkids?\b/ },
  { w: /activit|\bjeux\b|anniversaire|en groupe|insolite/, label: "activité", cat: /Activité|Stand-up/, txt: /\bjeux?\b|anniversaire|immersi|insolite/, plus: (p) => (/Activité|Stand-up/.test(`${p.cat || ""} ${p.cuisine || ""}`) ? 3 : 0) },
  // « à faire », « quand il pleut » : une vraie sortie, pas un resto qui parle d'anniversaire.
  { w: /\ba faire\b|\b(que|quoi) faire\b|\bon fait quoi\b|\b(on|qu[' ’]on) (peut|pourrait|va) faire\b|\b(sorties?|emmener|occuper)\b.*\b(ados?|adolescente?s?)\b|^(?!.*\bsoir).*\bidees? (de |d.(une )?)?sorties?\b|il pleut|\bpluie\b/, label: "activité", pluie: 1, must: 1, sortie: 1, test: (p) => /Activité|Stand-up/.test(`${p.cat || ""} ${p.cuisine || ""}`) },
  // « avec mes parents » : une table calme et classique (le calme est ajouté par gfWish).
  { w: /\b(beaux.)?parents\b/, label: "calme & classique", parents: 1, must: 1, test: (p) => !/Burger|Street|Sandwich|Fast/.test(`${p.cat || ""} ${p.cuisine || ""}`) && (/Français/.test(p.cat || "") || !!p.institution || /\bcalme|classique|tradition|institution|famil|bistrot|brasserie/.test(gfDit(p))) },
  { w: /\bfaim\b/, label: "à manger", env: "e:manger", must: 1 },
  { w: /\bchics?\b|\bclasse\b|exception|luxe|haut de gamme|occasion/, label: "chic", price: 4, prec: 1 },
  // « gastronomique », « étoilé » : des restaurants à partir de €€€ (ni boîtes, ni bars, ni parcs), ceux qui parlent
  // d'étoile ou de gastronomie d'abord. « près de l'étoile » reste la place.
  { w: /gastro|michelin|(?<!l[' ’])\betoilee?s?\b/, label: "gastronomique", must: 1, test: (p) => gfGastro(p), plus: (p) => (/etoil|michelin|gastronom/.test(gfDit(p)) ? 4 : 0) },
  // « dîner d'affaires » : un restaurant calme à partir de €€€.
  { w: /\baffaires\b|\bbusiness\b/, label: "affaires", must: 1, test: (p) => p.price >= 3 && gfManger(p) && !gfBruyant(p) && !/Brunch|Burger|Street/.test(gfKind(p)) && !/volonte|brunch/.test(gfDit(p)) },
  { w: /pas (trop )?cher|raisonnable|petit prix|budget|econom|bon marche|abordable|etudiant|fauche/, label: "€ ou €€", maxPrice: 2 },
  // Sans info « happy hour » dans les fiches, gfWish montre des bars et le dit.
  { w: /happy ?hours?/, label: "happy hour", test: (p) => /happy ?hour/.test(gfDit(p)) },
  { w: /\b(tres )?tard\b|apres minuit|nocturne/, label: "ouvert tard", must: 1, test: (p) => gfLate(p) },
  { w: /festi(?!n)|\bfete|\bdanse|ambiance|soiree|\bamis\b|ca bouge|\bbouge/, label: "festif", cat: /Soirée|festif|Bar|Tapas|Rooftop/, txt: /festi(?!n)|\bdj\b|\bfete/ },
  { w: /terrasse(?! ombragee)|dehors|soleil|rooftop|\bvue\b|exterieur|peniche|bord de l.eau|au bord de/, label: "terrasse & vue", cat: /Rooftop/, txt: /terrasse|rooftop|\bvues?\b|peniche|jardin|\bseine\b|bord de l.eau|\biles?\b/ },
  // « avec jardin » : seulement les adresses qui parlent d'un jardin, d'une cour ou d'un patio.
  { w: /\bjardins?\b(?! des plantes)|\bpatios?\b|terrasse ombragee/, label: "jardin ou cour", jardin: 1, must: 1, test: (p) => GF_JARDIN.test(gfDit(p)), plus: (p) => (GF_JARDIN.test(norm(p.name)) ? 2 : 0) },
  { w: /rapide|sur le pouce|\bvite\b|emporter|street|sandwich/, label: "sur le pouce", cat: /Street|Burger|Sandwich|Deli/, txt: /sandwich|falafel|a emporter|sur le pouce|banh.?mi|kebab|bagel/ },
  { w: /sucre|dessert|patiss|gateau|cookie|gouter|donut/, label: "sucré", cat: /Pâtisserie|Glacier|Café|Salon de thé/, txt: /cookie|patiss|\bglac|dessert|donut|\bchoux?\b/ },
  { w: /a volonte|\bbuffet|a gogo\b/, label: "à volonté", must: 1, test: (p) => /a volonte|\bbuffet|all you can eat/.test(gfDit(p)) },
  { w: /brun(c|s)h|petit.dej|(?<!\bdu )\bmatin\b/, label: "brunch", cat: /Brunch|Café/ },
  { w: /\bepice(e|s|es)?\b|spicy|piment|\breleve(e|s|es)?\b/, label: "épicé", cat: /Coréen|Thaï|Indien|Chinois|Mexicain|Sichuan/, txt: /\bepice(e|s|es)?\b|spicy|piment|\bmala\b/ },
  { w: /japon|onigiri/, label: "japonais", cat: /Japonais/ }, { w: /\bpates?\b|(?<!\b(place|porte|avenue|boulevard) d[' ’])italie|burrata/, label: "italien", cat: /Italien/ },
  { w: /burger/, label: "burger", cat: /Burger/ }, { w: /coree|coreen|bibimbap/, label: "coréen", cat: /Coréen/ }, { w: /\bchin(e|ois|oises?)\b|ravioli|dumpling/, label: "chinois", cat: /Chinois/ },
  { w: /couscous|tajine|maroc|oriental/, label: "oriental", cat: /Oriental/ }, { w: /liban|houmous|hummus|falafel/, label: "libanais", cat: /Libanais|Israélien|Oriental/ },
  { w: /mexi/, label: "mexicain", cat: /Mexicain/ }, { w: /\bindien|curry/, label: "indien", cat: /Indien/ }, { w: /\bthai/, label: "thaï", cat: /Thaï/ },
  { w: /francais|bistro/, label: "français", cat: /Français/ },
  // « brasserie » : les lieux qui se disent brasserie, les institutions d'abord (pas toute la cuisine française).
  { w: /brasserie(?! artisanale)/, label: "brasserie", must: 1, test: (p) => /brasserie(?! artisanale)/.test(gfDit(p)), plus: (p) => (p.institution ? 2 : 0) + (/brasserie/.test(norm(p.name)) ? 1 : 0) },
  // « salon de thé » : les vrais salons de thé (palaces, Angelina…), pas le bubble tea.
  { w: /salons? de the\b|\btea ?(time|room)\b/, label: "salon de thé", must: 1, test: (p) => /salon de the|tea ?(time|room)/.test(gfDit(p)) && !/bubble/.test(gfDit(p)), plus: (p) => (p.cat === "Salon de thé" ? 3 : 0) + (p.institution ? 2 : 0) }, { w: /viande|steak|grill|boeuf/, label: "viande", cat: /Steakhouse|Argentin|Viande/, txt: /viande|steak|boeuf|grill/ },
  { w: /fruits de mer|huitres?\b|ecailler/, label: "fruits de mer", must: 1, test: (p) => !/Soirée|Activité/.test(gfKind(p)) && /fruits de mer|\bhuitres?\b|ecailler|produits de la mer|poisson & fruits/.test(gfDit(p)), plus: (p) => (/fruits de mer|\bhuitre|ecailler/.test(gfDit(p)) ? 1 : 0) },
  { w: /poisson/, label: "poisson", cat: /Poisson/, txt: /poisson/ }, // « pot de départ », « un pot entre collègues » : on boit un verre (pas le pot-au-feu).
  { w: /cocktail|\bverres?\b|\bbars?\b|\bapero|\bboire\b|after.?work|\bpots?\b(?![ -]au[ -]feu)(?! de (terre|fleur))/, label: "un verre", env: "e:verre" },
  { w: /\bsalades?\b/, label: "salade", must: 1, test: (p) => /salade/.test(gfDit(p)) },
  { w: /\bcafes?\b|coffee|caffe/, label: "café", env: "e:cafe" }, { w: /soiree/, label: "soirée", env: "e:fete" },
  // « boîte », « danser », « club » : la catégorie Soirée seulement (ni stand-up ni resto festif).
  { w: /\bdanser\b|\bboites?\b|(?<!comed(?:ie|y)[ -]?)club(?!.?sandwich)/, label: "boîtes & clubs", must: 1, test: (p) => /Soirée/.test(gfKind(p)) },
  { w: /stand.?up|comedy|comedie[ -]?club|humoriste|\bhumour\b|one.?man|(?<!\b(diner|resto|restaurant)[ -])\bspectacles?\b/, label: "stand-up", must: 1, test: (p) => /Stand-up/.test(gfKind(p)) },
  // Styles de musique : seulement si des fiches les mentionnent (sinon gfWish le dit).
  ...[[/\btechno\b/, "techno", /\btechno\b/], [/\bhouse music\b|\b(boite|club|soiree|danser|musique)\b.*\bhouse\b/, "house", /\bhouse\b/], [/\blatinos?\b|\blatine\b|\b(?:musiques?|soirees?|ambiances?|danses?|bars?) latins?\b/, "latino", /\blatino?s?\b|\blatine\b/], [/\bsalsa\b/, "salsa", /\bsalsa\b/]]
    .map(([w, label, dit]) => ({ w, label, must: 1, style: 1, test: (p) => dit.test(gfDit(p)) && (/latino|salsa/.test(label) || /Soirée|festif|Bar|verre|Rooftop/.test(gfKind(p))) })),
  // Plats précis que peu de fiches citent : jamais toutes les adresses à la place.
  { w: /\bmoules?\b/, label: "moules", must: 1, test: (p) => /\bmoules\b/.test(gfDit(p)) },
  { w: /\bescargots?\b/, label: "escargots", must: 1, test: (p) => /escargot/.test(gfDit(p)) },
  { w: /savoyarde?s?\b/, label: "savoyard", must: 1, test: (p) => /savoyard|raclette/.test(gfDit(p)) },
  { w: /marches? de noel/, label: "marché de Noël", must: 1, test: (p) => /marche de noel/.test(gfDit(p)) },
  // « bar à vin » : seulement les lieux qui se disent bar à vin, wine bar, cave à manger… « vin » seul : ceux qui en parlent.
  { w: /\b(bars?|bistrots?|caves?) a vins?\b|wine ?bar|cave a manger/, label: "bar à vin", test: (p) => /\b(bar|bistrot|cave)s?( [a-z]+){0,3} (a|et) vins?\b|wine ?(bar|garden)|cave a manger|\bcaviste/.test(gfDit(p)) },
  { w: /(?<!\b(a|au) )\bvins?\b|\bcavistes?\b/, label: "vin", test: (p) => /\bvins?\b|\bwine\b|\bcaviste|cave a manger/.test(gfDit(p)) },
  { w: /kasher|casher|\bcachere?\b/, label: "kasher", flag: "kasher", diete: 1 }, { w: /halal/, label: "halal", flag: "halal", diete: 1 },
  // Un plat ou une cuisine précise : « must », les autres adresses ne sortent pas, même pour compléter (« grec pas cher »).
  // [ce qu'on tape, étiquette, ce que la fiche doit dire (type, cuisine, résumé ou nom)]
  ...[[/\bgre(c|cs|cque|cques|ek)\b/, "grec"], [/kebab|\bdoner\b/, "kebab", /kebab|\bdoner\b/], [/\bpokes?\b/, "poké", /\bpokes?\b/],
    [/\bcrepes?\b|creperie/, "crêpes", /\bcrepes?\b|creperie/], [/chicha|shisha|narguile/, "chicha", /chicha|shisha|narguile/],
    [/\btacos?\b/, "tacos", /\btacos?\b|mexicain/], [/pizz/, "pizza", /pizz/], [/sushi/, "sushi", /sushi/], [/\bramens?\b/, "ramen", /ramen/], [/\budon\b/, "udon", /udon/],
    [/couscous/, "couscous", /couscous/], [/fal+afel/, "falafel", /fal+afel/], [/[sc]hawarma/, "shawarma", /[sc]hawarma/], [/\bbagels?\b/, "bagel", /bagel/],
    [/bubble ?tea/, "bubble tea", /bubble ?tea/], [/\bbaos?\b/, "bao", /\bbaos?\b/], [/fondue/, "fondue", /fondue/], [/raclette/, "raclette", /raclette/],
    [/\bdim ?sums?\b/, "dim sum", /dim ?sum/], [/\bgyozas?\b/, "gyoza", /gyoza/], [/cheese ?cakes?/, "cheesecake", /cheese ?cake/], [/\brisottos?\b/, "risotto", /risotto/],
    [/\btiramisus?\b/, "tiramisu", /tiramisu/], [/\bmatchas?\b/, "matcha", /matcha/], [/\bpancakes?\b/, "pancakes", /pancake/], [/\bgaufres?\b/, "gaufres", /gaufre/],
    [/\bfocaccias?\b/, "focaccia", /focaccia/], [/\bcroissants?\b|viennoiseries?/, "croissants", /croissant|viennoiserie|boulang|bakery|patisserie/], [/\bomakase\b/, "omakase", /omakase/],
    [/ceviche/, "ceviche", /ceviche/], [/empanada/, "empanadas", /empanada/], [/\bpho\b|bo ?bun|vietnam/, "vietnamien", /vietnam|\bpho\b|bo ?bun/],
    [/espagnol|\btapas\b/, "tapas & espagnol", /espagnol|tapas/], [/peruvien/, "péruvien", /peruvien|perou/], [/argentin/, "argentin"], [/africain/, "africain"],
    [/\brusse\b/, "russe"], [/americain/, "américain"], [/portugais/, "portugais"], [/\bturcs?\b|\bturque/, "turc", /\bturcs?\b|\bturque/],
    [/bresilien/, "brésilien"], [/colombien/, "colombien"], [/cubain/, "cubain"], [/\bcorse\b/, "corse"], [/polonais/, "polonais"], [/tibetain/, "tibétain"],
    [/cambodgien/, "cambodgien"], [/indonesien/, "indonésien"], [/taiwanais/, "taïwanais"], [/philippin/, "philippin"], [/iranien|\bperse\b|persan/, "iranien", /iranien|persan/],
    [/mediterraneen/, "méditerranéen"], [/israelien/, "israélien"],
    // Cuisines de région : « sud-ouest » est alors une cuisine, pas l'Ouest de Paris.
    [GF_SUDOUEST, "cuisine du Sud-Ouest", /sud.ouest|\bbasque|gascon|gascogne|\blandais|perigord|cassoulet|confit de canard/], [/\bbasques?\b/, "basque", /\bbasque/],
    [/\blyonnaise?s?\b/, "lyonnais", /\blyonnais/], [/\balsacien(ne)?s?\b/, "alsacien", /alsacien|choucroute|flammekueche|tarte flambee/],
  ].map(([w, label, dit]) => ({ w, label, must: 1, test: (p) => (dit || w).test(gfDit(p)) })),
];

// Une activité précise : si aucune fiche n'en parle, gfWish montre les autres activités en le disant.
const GF_ACTIVITES = ["bowling", "karaoké", "escape game", "billard", "cinéma", "réalité virtuelle", "laser game", "karting", "patinoire", "paintball", "mini-golf", "accrobranche"];
// Début de mot seulement : « arc » ne doit pas trouver « Parc ».
const gfDebut = (t, x) => new RegExp("(^|[^a-z0-9])" + x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).test(t);
// « kasher » s'écrit aussi « cacher » : seuls « caché(e) », « secret(e) »… comptent (pas la « sauce secrète »).
const gfCache = (p) => /speakeasy|\bcachee?s?\b|\bsecret(e|es)?\b(?! (de|d)\b)|derriere (une?|la|sa)( [a-z]+){0,2} (porte|cabine|bibliotheque|facade|laverie|rideau)|porte derobee/.test(norm(`${p.summary || ""} ${p.name}`).replace(/(sauce|recette) secrete/g, " "));
const gfParc = (p) => /disneyland|parc disney|parc asterix|parc d.attraction/.test(norm(`${p.name} ${p.summary || ""}`));
// Activités : dans Paris d'abord, puis sans adresse, puis hors de Paris, les parcs d'attractions à la fin.
const gfLoinAct = (p) => (GF.city !== "paris" ? 0 : gfParc(p) ? 3 : p.arr || /\b750\d\d\b/.test(p.address || "") ? 0 : p.address ? 2 : 1);
const GF_VEGE = /vegan|vegetali(?:en|sme|ste)|vegetari|\bvege\b|veggie/; // pas « décor végétalisé »
// Goûter : 0 pâtisserie, salon de thé ou glacier, 1 café, 2 le reste (les brasseries qui ont un dessert).
const gfRangSucre = (p) => {
  const k = norm(`${p.cat || ""} ${p.cuisine || ""}`), nom = norm(p.name);
  if (/activit|soiree|stand/.test(k)) return 2;
  if (/patisserie|glacier|salon de the|boulang/.test(k) || /patisserie|salon de the|glacier|gelato|boulang|cookie|donut|chocolat/.test(nom)) return 0;
  if (/cafe|brunch/.test(k)) return /patiss|salon de the|cookie|gateau|\bchoux?\b/.test(gfDit(p)) ? 0 : 1;
  return !gfManger(p) && /patiss|\bglaces?\b|gelato|cookie|salon de the|gateau/.test(gfDit(p)) ? 1 : 2;
};
const gfManger = (p) => GF_ENVIES.find((f) => f.id === "e:manger").test(p) === 2;
const gfGastro = (p) => p.price >= 3 && !/Soirée|festif|Activité|Stand-up|Boire un verre|Bar\b/.test(gfKind(p)) && (gfManger(p) || /etoil|michelin|gastronom/.test(gfDit(p)));
// « resto pas italien » : la cuisine écartée. « italien sans pizza » : le plat seulement, les autres italiens restent. [ce qu'on tape, étiquette, ce qu'on retire (type, cuisine, nom)]
const GF_NON = [["italien(?:ne)?s?", "italien", /italien|pizz/], ["pizzas?|pizzerias?", "pizza", /pizz/], ["japonais(?:e)?", "japonais", /japon|sushi/], ["sushis?", "sushi", /sushi/], ["chinois(?:e)?", "chinois", /chinois/],
  ["francais(?:e)?", "français", /francais/], ["indien(?:ne)?", "indien", /indien/], ["thai(?:landais)?", "thaï", /thai/], ["coreen(?:ne)?", "coréen", /coreen/],
  ["mexicain(?:e)?", "mexicain", /mexicain|tacos/], ["tacos?", "tacos", /tacos/], ["libanais(?:e)?", "libanais", /libanais/], ["burgers?", "burger", /burger/], ["oriental(?:e)?", "oriental", /oriental|couscous/], ["couscous", "couscous", /couscous/],
  ["asiatique", "asiatique", /japon|chinois|coreen|thai|vietnam|asiat/], ["vegan|vegetarien(?:ne)?", "végétarien", /vegan|vegetali(?:en|sme|ste)|vegetari|\bvege\b|veggie/], ["ramens?", "ramen", /ramen/], ["kebabs?", "kebab", /kebab/]];
// « sans viande », « pas envie de poisson » : on retire les adresses qui en parlent (les végétariennes restent, devant).
const GF_SANS_PLAT = [
  { w: "(?:tres )?(?:epice(?:e|s|es)?|piment(?:e|ee|es|ees)?|spicy)", label: "plats épicés", out: /\bepice(e|s|es)?\b|piment|spicy|\bmala\b/ },
  { w: "viandes?|steaks?|boeuf", label: "viande", veg: 1, out: /viande|steak|boeuf|grill|burger|kebab|shawarma|chawarma|boucher|charcut|barbecue|\bbbq\b|argentin|rotisserie|poulet|canard|cochon|entrecote|tartare/ },
  { w: "porcs?|cochon|charcuterie|jambon", label: "porc", veg: 1, out: /porc\b|cochon|jambon|charcut|bacon|saucisson|\blard|rillettes|andouille|\bribs\b/ },
  { w: "fromages?", label: "fromage", out: /fromag|raclette|fondue|cheese/ },
  { w: "poissons?|fruits de mer|sushis?", label: "poisson", out: /poisson|sushi|fruits de mer|\bhuitres?\b|ecailler|saumon|\bthon\b|seafood|ceviche|\bpoke\b|produits de la mer|\bfish\b|japonais/ },
];
const GF_NON_AVANT = "\\b(?:pas|sans|ni|sauf) (?:(?:envie|fan) (?:(?:de|du|des) |d[' ’])?)?(?:(?:manger|trop) )?(?:(?:de|des|du|un|une|la|le|les) |d[' ’]|l[' ’])?(?:(?:la|le|les|de la) )?(?:(?:resto|restaurant|cuisine) )?";
function gfSans(n) {
  const sans = [];
  for (const [w, label, cat] of GF_NON) {
    const re = new RegExp(`${GF_NON_AVANT}(?:${w})(?![a-z])`, "g");
    const dits = n.match(re);
    if (!dits) continue;
    n = n.replace(re, " ");
    // Un plat nommé (« pas de pizza ») : les fiches dont le résumé en parle sortent aussi.
    const plat = (dits.join(" ").match(/pizz|sushi|burger|ramen|kebab|tacos|couscous/) || [])[0];
    sans.push({ label, out: (p) => cat.test(norm(`${p.cat || ""} ${p.cuisine || ""} ${p.name}`)) || (!!plat && gfDit(p).includes(plat)) });
  }
  for (const c of GF_SANS_PLAT) {
    const re = new RegExp(`(?:\\b(?:n[' ’])?aimes? pas (?:(?:le|la|les|de) )?|${GF_NON_AVANT})(?:${c.w})(?![a-z])`, "g");
    if (!re.test(n)) continue;
    n = n.replace(re, " ");
    sans.push({ label: c.label, veg: c.veg, mange: 1, out: (p) => { const d = gfDit(p); return !GF_VEGE.test(d) && c.out.test(d); } });
  }
  return { n: n.replace(/\s+/g, " ").trim(), sans };
}
const gfDit = (p) => norm(`${p.cat || ""} ${p.cuisine || ""} ${p.summary || ""} ${p.name}`);
// « calme » : on écarte soirées, stand-up et boîtes, et les lieux qui se disent calmes, cosy ou intimes passent devant.
const GF_CALME = /\b(au )?calme\b|\btranquille\b/;
const gfBruyant = (p) => /Soirée|Stand-up|festif/.test(`${p.cat || ""} ${p.cuisine || ""}`) || /boite de nuit|night.?club|clubbing|dancefloor|karaoke|\bdj\b/.test(gfDit(p));
const gfArr = (n) => (n === 1 ? "1<sup>er</sup>" : `${n}<sup>e</sup>`);
// Ville d'une adresse. L'IA n'écrit pas toujours le nom pareil (« Tel Aviv », « NYC », « Rishon LeZion »…) :
// on range les variantes et les villes voisines dans la bonne ville, et toute autre ville a sa propre page.
const GF_TLV_TOWNS = /Jaffa|Yafo|Rishon|Ramat ?Gan|Herzliya|Holon|Bat ?Yam|Givatayim|Petah|Petach|Bnei ?Brak|Ramat Hasharon|Or Yehuda|Givat ?Shmuel|Yehud\b|Kiryat Ono|Hod ?HaSharon|Ra'?anana|Kfar ?Saba|Be'?er ?Ya'?akov|Rosh ?HaAyin|Nes ?Ziona|\bLod\b|Ramla|Airport City|Ramat ?Efal/i;
// Les villes collées à Jérusalem, regroupées dans « Autour de Jérusalem ».
const GF_JER_TOWNS = /Mevaseret|Ma'?ale Adumim/i;
const gfCityNorm = (c) => String(c || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
function gfCityOf(p) {
  if (p.list !== "villes") return "paris";
  const c = gfCityNorm(p.city);
  if (!c || c === "autour de paris" || /^paris\b|ile de france/.test(c)) return "paris";
  if (/new york|^nyc$|manhattan|brooklyn|queens|bronx|staten/.test(c)) return "ny";
  if (/tel ?aviv|^tlv$/.test(c) || GF_TLV_TOWNS.test(c)) return "tlv";
  if (/jerusal|yerushala/.test(c) || GF_JER_TOWNS.test(c)) return "jer";
  return "v:" + String(p.city).trim();
}
// Les quatre villes de base, puis les autres villes, seulement à partir de 5 adresses : une adresse isolée
// (ex. un reel enregistré à Vienne) n'ajoute pas une ville vide à la barre ; elle reste dans la recherche et Mes listes.
const GF_VILLE_MIN = 5;
function gfCities(toutes) {
  const nb = {};
  for (const p of S.places) { const id = gfCityOf(p); if (id.startsWith("v:") && !p.closed && p.list !== "pending") nb[id] = (nb[id] || 0) + 1; }
  const extra = Object.keys(nb).filter((id) => toutes || nb[id] >= GF_VILLE_MIN).sort((a, b) => a.localeCompare(b, "fr"));
  return [...GF_CITIES.filter((c) => !(gfPauseOn() && GF_PAUSE.has(c.id))), ...extra.map((id) => ({ id, name: id.slice(2), kick: `À ${id.slice(2)}`, zoneTitle: "Par quartier", other: true }))];
}
// Villes masquées (celles où on ne compte pas aller) : elles disparaissent de l'accueil et de la recherche,
// sans rien effacer. On les réaffiche quand on veut depuis « Villes ».
const gfHidden = () => new Set(store.get("gfHide", []));
const gfShown = () => { const h = gfHidden(), all = gfCities(), v = all.filter((x) => !h.has(x.id)); return v.length ? v : all.slice(0, 1); };
let gfHidVu = null, gfHidSet = null; // relu à chaque adresse : on ne redécode que s'il a changé
const gfVisible = (p) => { const v = localStorage.getItem("gfl.gfHide"); if (!gfHidSet || v !== gfHidVu) { gfHidVu = v; gfHidSet = gfHidden(); } return !gfHidSet.has(gfCityOf(p)); };
function gfSetHidden(id, hide) {
  const h = gfHidden();
  if (hide) h.add(id); else h.delete(id);
  if (hide && !gfCities().some((x) => !h.has(x.id))) { toast("Garde au moins une ville"); return false; }
  // Date du geste, pour la synchro entre téléphones (voir gfMergeHide dans plus.js).
  if (hide !== gfHidden().has(id)) store.set("gfHideAt", { ...store.get("gfHideAt", {}), [id]: hide ? Date.now() : -Date.now() });
  store.set("gfHide", [...h]);
  return true;
}
const gfCity = () => gfShown().find((x) => x.id === GF.city) || (GF.city = gfShown()[0].id, gfShown()[0]);
function gfCitiesPanel() {
  const h = gfHidden();
  // Même compte que les boutons de l'accueil (sans doublon ni lieu fermé), y compris pour une ville masquée.
  const n = (id) => { const k = new Set(); for (const p of S.places) if (gfCityOf(p) === id && !p.closed && p.list !== "pending" && (id !== "paris" || /^\d+$/.test(gfZone(p)))) k.add(norm(p.name).replace(/[^a-z0-9]/g, "") + "|" + (p.arr || "")); return k.size; };
  openPanel(`<h2 class="panel-title">Mes villes</h2>
    <p class="panel-sub">Masque les villes où tu ne comptes pas aller : elles disparaissent de l'accueil et de la recherche. Rien n'est effacé, tu peux les réafficher quand tu veux.</p>
    <div class="gf-cityset">${gfCities().map((x) => `<div class="row"><span><b>${esc(x.name)}</b><small>${n(x.id)} adresse${n(x.id) > 1 ? "s" : ""}</small></span>
      <button class="pill-toggle" data-gf-hide="${esc(x.id)}" aria-pressed="${!h.has(x.id)}">${h.has(x.id) ? "Masquée" : "Affichée"}</button></div>`).join("")}</div>`, "settings");
}
const gfIsPrec = (p) => p.list === "precieuses" || !!p.prec || (p.list === "villes" && p.price >= 4);
function gfZone(p) {
  const a = p.address || "";
  if (gfCityOf(p) === "paris") return p.list === "villes" ? "Autour de Paris" : p.arr ? String(p.arr) : "";
  if (gfCityOf(p) === "ny") {
    if (/Brooklyn/i.test(a)) return "Brooklyn";
    if (/Queens|Flushing|Astoria|Long Island City|Jackson Heights/i.test(a)) return "Queens";
    if (/Bronx/i.test(a)) return "Bronx";
    if (/Staten/i.test(a)) return "Staten Island";
    return a && a !== "New York" ? "Manhattan" : "";
  }
  if (gfCityOf(p) === "tlv") {
    // « Tel Aviv-Yafo » et « Derech Jaffa » (rue du centre) ne veulent pas dire Jaffa.
    const b = a.replace(/Tel[- ]?Aviv[- ]Yafo|Dere(c)?k?h (Jaffa|Yafo)/gi, "Tel Aviv");
    if (/Jaffa|Yafo|HaDolfin/i.test(b)) return "Jaffa";
    // Comme « Autour de Paris » : les villes voisines (Ramat Gan, Herzliya, Rishon…) dans une seule plaque.
    if (GF_TLV_TOWNS.test(`${p.city || ""} ${b}`)) return "Autour de Tel-Aviv";
    return "Centre";
  }
  if (gfCityOf(p).startsWith("v:")) return String(p.zone || p.city).trim();
  if (gfCityOf(p) === "jer") {
    if (GF_JER_TOWNS.test(`${p.city || ""} ${a}`)) return "Autour de Jérusalem";
    if (/Mahane Yehuda|Machane Yehuda/i.test(a)) return "Mahane Yehuda";
    return /Vieille ville|Old City/i.test(a) ? "Vieille ville" : "Centre-ville";
  }
  return "";
}
function gfSign(z) {
  const num = /^\d+$/.test(z);
  const kick = GF.city === "paris" ? (num ? "Arrt" : "Île-de-France") : GF.city === "ny" ? "NYC" : GF.city === "tlv" ? "Tel-Aviv" : GF.city === "jer" ? "Jérusalem" : GF.city.slice(2);
  return `<span class="sign ${num ? "" : "txt"}"><span class="k">${kick}</span><span class="n">${num ? gfArr(+z) : esc(z)}</span></span>`;
}
// Ordre des cuisines = ordre de la note (Français, Italien, Japonais…).
let GF_CORD = null;
const gfCord = (c) => {
  if (!GF_CORD) { GF_CORD = {}; S.places.forEach((p) => { if (p.cat && !(p.cat in GF_CORD)) GF_CORD[p.cat] = Object.keys(GF_CORD).length; }); }
  return c in GF_CORD ? GF_CORD[c] : 999;
};
// Listes rangées par moment (ex. la liste Tel-Aviv : petit-déj, déjeuner, dîner, verre, fancy, street, divers) :
// le moment est dans « cat », la cuisine dans « cuisine ».
const GF_MOMENTS = ["Petit-déjeuner", "Déjeuner", "Dîner", "Boire un verre", "Fancy", "Street food", "Divers"];
const gfMoment = (p) => (p.list === "villes" && p.cuisine && GF_MOMENTS.includes(p.cat) ? p.cat : null);
const gfCuis = (p) => (GF.prec && p.list === "precieuses" ? p.cuisine || null : gfMoment(p) ? p.cuisine : p.cat);
const gfOutOf = (p) => { const c = p.list === "precieuses" || p.list === "sorties" ? p.cat : p.prec; return c && GF_OUT[c] ? c : null; };
const gfGroup = (p) => gfCuis(p) || GF_OUT[gfOutOf(p)] || "Autres";
// Fermé définitivement : masqué des listes de l'accueil aussi, sauf s'il est dans tes testés ou envies (comme app.js, PR #118).
const gfOuvert = (p) => !p.closed || p.tested || p.want;
const gfPool = () => S.places.filter((p) => gfCityOf(p) === GF.city && gfOuvert(p) && (GF.prec ? gfIsPrec(p) : p.list !== "precieuses" && p.list !== "sorties"));
// Sorties & activités : à part des Précieuses (réservées au haut de gamme) et des restos.
const gfSorties = () => S.places.filter((p) => gfCityOf(p) === GF.city && gfOuvert(p) && p.list === "sorties");
// Les institutions : brasseries mythiques et adresses légendaires, toutes listes confondues.
// Dans les Précieuses, on garde les institutions qui en font partie.
// Un même lieu rangé dans deux listes (Lapérouse dans Paris et dans les Précieuses) ne sort qu'une fois, avec sa photo s'il en a une.
// Même nom + même arrondissement (ou adresse) : la même adresse rangée dans deux listes.
const gfCle = (p) => norm(p.name).replace(/[^a-z0-9]/g, "") + "|" + (p.arr || norm(p.address).replace(/[^a-z0-9]/g, "").slice(0, 24));
const gfUniq = (L) => { const by = new Map(); for (const p of L) { const k = gfCle(p); const o = by.get(k); if (!o || (!gfGoodPhoto(o.photo) && gfGoodPhoto(p.photo))) by.set(k, p); } return [...by.values()]; };
const gfInst = () => gfUniq(S.places.filter((p) => p.institution && gfOuvert(p) && gfCityOf(p) === GF.city && (!GF.prec || gfIsPrec(p))));
const gfZones = (P) => { const m = {}; P.forEach((p) => { const z = gfZone(p); if (z) m[z] = (m[z] || 0) + 1; }); return m; };
function gfZkeys(P) {
  const Z = gfZones(P);
  const ks = GF.city === "paris"
    ? [...Array.from({ length: 20 }, (_, i) => String(i + 1)).filter((k) => Z[k]), ...(Z["Autour de Paris"] ? ["Autour de Paris"] : [])]
    : Object.keys(Z).sort((a, b) => (/^Autour/.test(a) - /^Autour/.test(b)) || Z[b] - Z[a]);
  return { Z, ks };
}
const gfGoodPhoto = (u) => u && !/logo|icon|favicon|placeholder|\.svg|\d{3,4}x\d{3,4}/i.test(u);
const gfPhoto = (arr, seed = 0) => { const w = arr.filter((p) => gfGoodPhoto(p.photo)); return w.length ? w[seed % w.length].photo : ""; };
// Sans photo (on ne montre que celles qu'on a le droit de montrer, voir photoOk) : une couleur de la palette plutôt que du gris.
const GF_TILE = ["fr", "it", "cafe", "bar", "orient", "asia", "jp", "burger", "fun"];
// Tuile de catégorie sans photo : une photo d'illustration libre de droits (images/stock, crédits dans les mentions légales).
const GF_STOCK = new Set(["activite", "africain", "americain", "argentin", "bar", "bar-a-cocktails", "bar-a-vin", "bar-resto", "bistrot", "boire-un-verre", "boukhare", "brasserie", "bresilien", "brunch", "burger", "cafe", "cambodgien", "chinois", "colombien", "coreen", "corse", "creperie", "cubain", "dejeuner", "deli", "diner", "divers", "epicerie", "espagnol", "fancy", "francais", "fusion", "glacier", "grec", "grillades", "indien", "indonesien", "irakien", "iranien", "israelien", "italien", "japonais", "latino", "libanais", "marche", "mediterraneen", "menu-degustation", "mexicain", "oriental", "patisserie", "peruvien", "petit-dejeuner", "philippin", "pizza", "poisson-fruits-de-mer", "polonais", "resto", "resto-festif", "rooftop", "russe", "sabich", "salon-de-the", "sandwichs", "shawarma", "soiree", "stand-up", "steakhouse", "street-food", "taiwanais", "tapas", "thailandais", "tibetain", "vegan", "viande", "viande-grill", "vietnamien", "yemenite"]);
const gfSlug = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const gfStock = (key) => { const k = gfSlug(key); return k && GF_STOCK.has(k) ? `images/stock/${k}.jpg` : ""; };
// Photos des tuiles chargées seulement quand la tuile approche de l'écran, et en taille adaptée (note Google du 23/12/2026 :
// la page d'accueil chargeait 8,7 Mo de photos d'un coup, dont des photos Wikimedia en 1 280 px pour des tuiles de 170 px).
const gfSmall = (u) => /^https:\/\/(upload|thumb)\.wikimedia\.org\/.*\/thumb\//.test(u) ? u.replace(/\/(\d{3,4})px-/, (m, n) => (+n > 500 ? "/500px-" : m)) : u;
const gfBg = (u, i = 0, key) => { u = u || (key ? gfStock(key) : ""); return u ? `data-bg="${esc(gfSmall(u))}"${key && gfStock(key) ? ` data-fb="${gfStock(key)}"` : ""}` : `style="background-color:var(--c-${GF_TILE[i % GF_TILE.length]})"`; };
// Une image de fond qui échoue ne dit rien : on la charge à côté pour le savoir. En échec, l'image de secours (la même que
// thumbHtml) prend sa place et l'adresse d'origine est gardée dans data-bg-ko, pour réessayer au retour du réseau.
const gfFond = (el, u) => { el.style.backgroundImage = `url(${JSON.stringify(u)})`; };
function gfSecours(el) {
  const id = el.closest("[data-gf-id]")?.dataset.gfId, p = id && S.places.find((x) => String(x.id) === id);
  const fb = p ? stockOf(p) : el.getAttribute("data-fb");
  if (fb) gfFond(el, fb); else el.style.backgroundColor = `var(--c-${GF_TILE[0]})`;
}
function gfEssai(el, u, ok, ko) { const im = new Image(); im.onload = () => ok && ok(); im.onerror = () => ko && ko(); im.src = u; }
function gfShowBg(el) {
  const u = el.getAttribute("data-bg"); if (!u) return; el.removeAttribute("data-bg");
  gfFond(el, u);
  gfEssai(el, u, null, () => { el.setAttribute("data-bg-ko", u); gfSecours(el); });
}
addEventListener("online", () => document.querySelectorAll("[data-bg-ko]").forEach((el) => {
  const u = el.getAttribute("data-bg-ko");
  gfEssai(el, u, () => { el.removeAttribute("data-bg-ko"); el.style.backgroundImage = "none"; gfFond(el, u); });
}));
const gfLazy = "IntersectionObserver" in window ? new IntersectionObserver((es) => es.forEach((e) => {
  if (!e.isIntersecting) return;
  // dans un rail qui défile de côté, on prépare aussi les 2 tuiles suivantes pour qu'elles soient prêtes au glissement
  let n = e.target; for (let k = 0; k < 3 && n; k++, n = n.nextElementSibling) { if (n.hasAttribute && n.hasAttribute("data-bg")) { gfShowBg(n); gfLazy.unobserve(n); } }
}), { rootMargin: "400px 300px" }) : null;
const gfWatch = (el) => { if (gfLazy) gfLazy.observe(el); else gfShowBg(el); };
new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) { if (n.nodeType !== 1) continue; if (n.hasAttribute("data-bg")) gfWatch(n); if (n.firstElementChild) n.querySelectorAll("[data-bg]").forEach(gfWatch); } })
  .observe(document.documentElement, { childList: true, subtree: true });
const gfCount = (n) => `${n} adresse${n > 1 ? "s" : ""}`;

// Quartier avec une faute d'une lettre (« st germin ») : au plus une lettre en trop, en moins ou changée.
const gfPresque = (a, b) => {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  let j = 0; while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return Math.max(a.length, b.length) - i - j <= 1;
};
const GF_FAUTES = { "saint germain": "Saint-Germain", marais: "Marais", montmartre: "Montmartre", abbesses: "Montmartre", pigalle: "Pigalle", bastille: "Bastille", oberkampf: "Oberkampf", belleville: "Belleville", batignolles: "Batignolles", chatelet: "Châtelet", montparnasse: "Montparnasse", trocadero: "Trocadéro", mouffetard: "Quartier latin" };
function gfQuartierPresque(n) {
  const m = n.replace(/\bste?\b[ .-]*/g, "saint ").split(/[^a-z0-9]+/).filter(Boolean);
  const essais = [...m, ...m.slice(1).map((w, i) => `${m[i]} ${w}`)];
  const k = Object.keys(GF_FAUTES).find((k) => essais.some((e) => e.length >= 5 && gfPresque(e, k)));
  return k ? GF_QUARTIERS.find((s) => s.label === GF_FAUTES[k]) : null;
}
// « ouvert maintenant » et « près de moi » tapés : mêmes effets que les puces.
const GF_DIT = [
  { id: "soir", w: /\b(ouverte?s? )?ce soir\b/ },
  { id: "open", w: /\bouverte?s? (maintenant|en ce moment|la maintenant)\b|\bouverts?$|\bopen now\b|\b(la )?maintenant\b|\btout de suite\b/ },
  { id: "near", w: /\b(?:pres|autour|a cote|proche|vers|a proximite|pas (?:trop )?loin|dans (?:le )?(?:coin|quartier)) (?:de |d[' ’])?(?:moi|chez moi|nous|chez nous|ici|la maison)\b|\ba cote\b(?! (?:de|du|des|d)\b)|\ba proximite\b(?! (?:de|du|des|d)\b)|\bpres d[' ’]?ici\b/ },
  // « pas loin », « dans le coin » : près de moi si la position est connue ; sinon on ne bloque pas la recherche.
  { id: "near", flou: 1, w: /\bpas (?:trop )?loin\b(?! (?:de|du|des|d)\b)|\bdans (?:le )?(?:coin|quartier)\b(?! (?:de|du|des|d|latin)\b)/ },
];
// Fautes courantes et écriture SMS (phrase déjà sans accents ni majuscules) : « resto pa chere » ignorait le prix.
const GF_SMS = [
  [/\bpas? ?((?:trop|tro) )?che(?:r|re|rs|res)\b/g, (m, t) => `pas ${t ? "trop " : ""}cher`], [/\bpa (?=(?:trop )?loin\b)/g, "pas "],
  [/\b(?:apre?m(?:idi)?|apres ?midi|apm)\b/g, "apres-midi"], [/\bce ?soi\b|\bcesoir\b/g, "ce soir"], [/\b(?:koi|kwa)\b/g, "quoi"], [/\bpr\b/g, "pour"],
  [/\bter(?:r)?as(?:s)?e(s?)\b/g, "terrasse$1"], [/\broof ?toop?\b|\broof top\b/g, "rooftop"], [/\bgou(?:t)?te(?:r|z)?\b/g, "gouter"],
  [/\b(?:p[' ’]?ti|ptit)[ .-]?(?=dej)/g, "petit "], [/\banniv\b/g, "anniversaire"], [/\b(?:bouffer|grailler)\b/g, "manger"],
  // Un peu d'anglais (New York) et des heures dites en intervalle.
  [/\b(\d{1,2})(?::(\d\d))? ?(am|pm)\b/g, (m, h, min, x) => `${x === "pm" ? (+h % 12) + 12 : +h % 12}h${min || ""}`], [/\bmidnight\b/g, "minuit"], [/\bafter (?=\d|minuit)/g, "apres "],
  [/\bbefore (?=\d)/g, "avant "], [/\buntil (?=\d|minuit)/g, "jusqu'a "], [/\bat (?=\d+h|minuit)/g, "a "], [/\bcheap eats?\b/g, "manger pas cher"], [/\bcheap\b/g, "pas cher"], [/\bdrinks\b/g, "un verre"],
  [/\bwine bars?\b/g, "bar a vin"], [/\bice creams?\b/g, "glace"], [/\bwhere (?:can|should|do) (?:i|we) (?=eat\b|drink\b)/g, "where to "], [/\b(?:with a|great|nice) view\b/g, "avec vue"], [/^(?:i[' ’]?m |we[' ’]?re )?hungry$/g, "manger"],
  [/\brestaurants? (?=near\b)/g, "resto "], [/\bdinner\b/g, "diner"], [/\blunch\b/g, "dejeuner"], [/\bbreakfast\b/g, "petit dejeuner"], [/\b(?:food|(?<!to )eat) (?=near\b)/g, "manger "],
  [/\bnear (?:by|me)\b|\bnearby\b/g, "pres de moi"], [/\bnear (?:to )?(?:the )?/g, "pres de "], [/\beiffel tower\b/g, "tour eiffel"],
  [/\b(?:evjf|evg|enterrement de vie de (?:jeune fille|garcons?|celibataire))\b/g, "soiree en groupe"],
  [/\bcof+e+ shops?\b/g, "coffee shop"], [/\bafter[ -]works?\b/g, "afterwork"],
  [/\b(?:entre|de) (\d{1,2} ?(?:h(?:eures?)?)(?: ?[0-5]\d)?) (?:et|a) \d{1,2} ?(?:h(?:eures?)?)(?: ?[0-5]\d)?(?![a-z0-9])/g, "a $1"],
  [/\brepas (?:de |en )famille\b(?: \d{1,2}$)?/g, "restaurant en famille"], [/\b(?:pas (?:trop |tres )?|peu |non )bruyante?s?\b/g, "calme"],
  // « on est 12 dimanche midi » : le nombre de convives n'est pas dans les fiches (« on est 6 » n'est pas le 6e).
  [/\b(?:on (?:est|sera|serait|serai)|nous (?:sommes|serons)) (?:a )?\d{1,3}(?! ?(?:h|e|er|eme|€|euros?|balles?)(?![a-z]))(?![\d])(?: a (?=manger|diner|dejeuner|table))?/g, " "],
  [/\bvg\b/g, "vegetarien"], [/\bspeak[ -]easy\b/g, "speakeasy"], [/\bun ver\b/g, "un verre"], [/\bouver\b/g, "ouvert"], [/\bmaintenan\b|\bmtn\b/g, "maintenant"], [/\b(1\d|20|[1-9]) ?(?:eme|ieme|em)\b/g, "$1eme"],
];
// « on va où ce soir », « où sortir samedi », « sortir ce week-end » : la tournure n'est pas une envie, le reste de la phrase si.
const GF_OU_RE = /^(?:(?:on (?:va|sort|peut aller|peut sortir|pourrait aller)|(?:j[' ’]?(?:irais|vais)|je (?:vais|sors))) ou|ou (?:est[- ]ce qu[' ’]?(?:e )?(?:on |je )?|on |je )?(?:(?:peut|pourrait|peux)[- ](?:on )?)?(?:sortir|aller|va|vais|sort|sors)(?:[- ]t[- ]on|[- ]on)?|(?:que|quoi|qu[' ’]?est[- ]ce qu[' ’]?on peut|on peut) faire|(?:envie de |(?:on|je) (?:veut|veux|voudrait|voudrais) )?sortir)(?![a-z])/;
const GF_QUAND_RE = /^(?:(?:pour|ce|cet|cette|le|les|du|un|demain|apres|soir|midi|matin|apres-midi|aujourd[' ’]?hui|nuit|week[- ]?end|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|prochain|\d+|janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)(?: |$))*$/;
function gfOu(n) {
  const m = n.match(GF_OU_RE);
  if (!m || S.places.some((p) => norm(p.name).startsWith(n))) return n;
  const reste = n.slice(m[0].length).replace(/^[ ,?!]+|[ ?!]+$/g, "").replace(/^on (?:va|sort) /, "");
  if (/faire$/.test(m[0]) && !reste.startsWith("ce soir")) return n;
  if (reste && !GF_QUAND_RE.test(reste)) return reste;
  if (/soir\b/.test(reste)) return reste.replace(/^pour /, "");
  return `${/sort/.test(m[0]) ? "soiree" : "idee de sortie"} ${reste}`.trim();
}
// « réveillon », « nouvel an », « jour de l'an » : le 31 décembre (Noël : le 24), avec la note des jours de fête.
function gfReveillon(n) {
  if (/nouvel an (?:chinois|lunaire|juif|berbere)/.test(n)) return n;
  const m = n.match(/(?:\b(?:pour|du|de|le|au|a) (?:le |la )?)?(?:reveillons?|(?:la )?saint[- ]sylvestre|nouvel an|jour de l[' ’]?an|new year(?:[' ’]?s)?(?: eve)?)(?: (?:du|de la|de|le|la|au)(?: (?:31|24|nouvel an|saint[- ]sylvestre|jour de l[' ’]?an|noel))?)*(?: noel)?(?: decembre)?(?![a-z0-9])/);
  if (!m || S.places.some((p) => norm(p.name).startsWith(n))) return n;
  const noel = /noel|24/.test(m[0]), jour = /jour de l/.test(m[0]) && !/soir/.test(n), reste = n.replace(m[0], " ").replace(/\s+/g, " ").trim();
  return `${reste || (noel ? "restaurant" : jour ? "" : "soiree")} ${noel ? "24 decembre" : jour ? "1er janvier" : "31 decembre"}`.trim();
}
const gfSms = (n) => gfFautes(GF_SMS.reduce((s, [re, par]) => s.replace(re, par), n));
// Une lettre de travers dans un mot clé (« sushy », « cokctail », « italein », « maintenan ») : on lit le mot voulu.
// Jamais un mot que l'appli connaît, ni un nom d'adresse (même en cours de frappe ou mal tapé).
const GF_CLES = "boulangerie restaurant maintenant italien italienne japonais japonaise chinois chinoise coreen indien indienne libanais mexicain vietnamien thailandais marocain francais francaise espagnol portugais peruvien israelien sushi sushis ramen burger burgers pizza pizzas pizzeria tapas brunch cocktail cocktails verre terrasse rooftop romantique patisserie gouter dejeuner petit-dejeuner vegetarien kasher casher halal brasserie bistrot gastronomique steak viande poisson crepe crepes creperie glace glacier karaoke bowling musee concert enfants famille anniversaire amoureux boulogne neuilly montreuil vincennes levallois pantin versailles courbevoie puteaux nanterre suresnes asnieres clichy vanves malakoff montrouge creteil bobigny".split(" ");
function gfFautes(n) {
  if (!S.places.length) return n;
  const tapes = n.split(" "), louche = (m) => /^[a-z]{5,}$/.test(m) && !GF_CLES.includes(m) && !gfConnu(m);
  if (!tapes.some(louche)) return n;
  const noms = S.places.flatMap((p) => (p.list === "pending" ? [] : gfPlat(p.name).split(" ")));
  if (gfApproche(n).some((x) => !x.debut)) return n;
  return tapes.map((m) => (louche(m) && !noms.some((w) => w.startsWith(m)) && GF_CLES.find((c) => c[0] === m[0] && !c.startsWith(m) && gfEcart(m, c).entier <= 1)) || m).join(" ");
}
// « paris 11 » veut dire le 11e.
const gfParisArr = (n) => n.replace(/\bparis[ -](1\d|20|[1-9])\b(?! ?(e|eme|er|€|euros?|balles?)(?![a-z]))/g, (m, a) => (a === "1" ? "1er" : `${a}e`));
// « a 10 balles », « moins de 15 € »
const GF_SOMME = /(?:\b(?:a|moins de|max(?:imum)?|pour) )?\b(\d{1,3}) ?(?:€|euros?\b|balles?\b)/;
// « thé » (la boisson) n'est pas l'article anglais « the » (The Hoxton) : on cherche un salon de thé.
const gfThe = (q) => {
  const t = String(q).toLowerCase().normalize("NFC");
  return /(?<![\p{L}])thés?(?![\p{L}])/u.test(t) || /^\s*un the\s*$/.test(t)
    ? t.replace(/(?<!salons? de )(?<![\p{L}])(thés?|the)(?![\p{L}])/u, "salon de thé") : q;
};
// « where to eat french food » : le peu d'anglais qu'on comprend.
const gfAnglais = (n) => (/where to (?:eat|drink)|\bfrench (food|cuisine|restaurant)/.test(n) ? n.replace(/where to eat/g, "manger").replace(/where to drink/g, "un verre").replace(/\bfrench\b/g, "francais").replace(/\bfood\b/g, " ").replace(/\s+/g, " ").trim() : n);
// Un filtre d'ouverture est demandé : les adresses sans horaires passent à la suite, sous « Horaires à vérifier ».
const gfAVerif = (labels) => (labels || []).some((l) => /^(Ouvert maintenant|Ce soir|ouvert (à|jusqu|avant|après|dès))/.test(l));
function gfCartes(res, labels, max, carte) {
  const split = gfAVerif(labels), sur = split ? res.filter((p) => hasOh(p.p || p)) : res, flou = split ? res.filter((p) => !hasOh(p.p || p)) : [];
  const bloc = (L) => (L.length ? `<div class="cards">${L.slice(0, max).map(carte).join("")}</div>${L.length > max ? `<p class="none">Et ${L.length - max} autres : précise ta recherche.</p>` : ""}` : "");
  return bloc(sur) + (flou.length ? gfTitreVerif(flou.length) + bloc(flou) : "");
}
const gfTitreVerif = (n) => `<div class="subhead averif" style="--sc:var(--muted)"><h3>Horaires à vérifier</h3><i></i><span>${n}</span></div>`;
function gfWish(q, P) {
  // « est-ce que c'est ouvert » ne parle pas de l'Est de Paris
  let n = gfAnglais(gfParisArr(gfSms(norm(gfThe(q))))).replace(/\b(c|n|qu)[' ]?est\b|\best-ce\b|\b(mon|ma|mes)\b/g, " ").replace(/\s+/g, " ").trim();
  n = n.replace(GF_PERSONNES, " ").replace(/\s+/g, " ").trim();
  const non = gfSans(n); n = non.n;
  const dits = [...new Set(GF_DIT.filter((d) => d.w.test(n) && (!d.flou || S.me)).map((d) => d.id))];
  for (const d of GF_DIT) n = n.replace(d.w, " ").trim();
  const somme = n.match(GF_SOMME);
  if (somme) n = n.replace(GF_SOMME, " ").replace(/\s+/g, " ").trim();
  let hit = GF_CONCEPTS.filter((c) => c.w.test(n));
  if (somme) {
    const max = +somme[1] <= 15 ? 1 : +somme[1] <= 30 ? 2 : 3;
    hit = [...hit.filter((c) => !c.maxPrice), { w: GF_SOMME, label: ["€", "€ ou €€", "jusqu'à €€€"][max - 1], maxPrice: max }];
  }
  // « bar à vin » : ni « un verre » en plus, ni « vin » une seconde fois.
  if (hit.some((c) => c.label === "bar à vin")) hit = hit.filter((c) => c.label !== "un verre" && c.label !== "vin");
  // « à faire » : une seule étiquette « activité » ; « un resto à faire » reste un resto.
  if (hit.some((c) => c.pluie)) hit = /resta?u|\bresto|\bmanger\b/.test(n) ? hit.filter((c) => !c.pluie) : hit.filter((c) => c.pluie || c.label !== "activité");
  // « idée de sortie, boire un verre » : le type de lieu demandé l'emporte sur « activité ».
  if (hit.some((c) => c.env)) hit = hit.filter((c) => !c.pluie);
  const a = (l) => hit.some((c) => c.label === l);
  // « quoi faire avec des ados » : l'activité compte, « ados » ne réduit pas aux fiches qui parlent de famille.
  // « que faire avec des enfants » : les fiches qui en parlent d'abord, puis les autres activités, sauf celles pour adultes.
  if (hit.some((c) => c.label === "enfants / famille") && hit.some((c) => c.label === "activité") && !/\bados?\b|\badolescente?s?\b/.test(n)) hit = hit.map((c) => (c.label === "enfants / famille" ? { ...c, bonus: 1 }
    : c.label === "activité" ? { w: c.w, label: c.label, must: 1, sortie: 1, test: (p) => /Activité/.test(`${p.cat || ""} ${p.cuisine || ""}`) && !/cocktail|alcool|verre|stress|enigme|mort\b|instructeur|fluorescent/.test(gfDit(p)) } : c));
  if (/\bados?\b|\badolescente?s?\b/.test(n) && hit.some((c) => c.sortie || c.label === "activité")) hit = hit.map((c) => (c.label === "enfants / famille" ? { ...c, bonus: 1 } : c));
  // « goûter », « un gâteau » : des pâtisseries, salons de thé, glaciers et cafés, pas une brasserie qui a un dessert.
  const gout = /\bgouter\b|\bgateaux?\b/.test(n) && a("sucré");
  if (gout) hit = hit.map((c) => (c.label === "sucré" ? { w: c.w, label: "sucré", must: 1, test: (p) => gfRangSucre(p) < 2, plus: (p) => (gfRangSucre(p) ? 0 : 2) } : c));
  // « un verre en groupe » : « en groupe » ne demande pas une activité.
  if (a("un verre")) hit = hit.filter((c) => c.label !== "activité" || c.w.test(n.replace(/en groupe/g, "")));
  // Aucune fiche d'ici ne dit « salade » : on le dit, et on montre le reste de la demande, ou du léger.
  const sansSalade = a("salade") && P.length > 0 && !P.some((p) => /salade/.test(gfDit(p)));
  if (sansSalade) {
    hit = hit.filter((c) => c.label !== "salade");
    if (!hit.some((c) => c.env || c.must || c.cat)) hit.push(GF_CONCEPTS.find((c) => c.label === "léger & frais"));
  }
  // « salade à emporter » : la salade est demandée, « sur le pouce » passe seulement devant.
  if (a("salade")) hit = hit.map((c) => (c.label === "sur le pouce" ? { ...c, bonus: 1 } : c));
  if (a("stand-up")) hit = hit.filter((c) => !["soirée", "festif", "boîtes & clubs"].includes(c.label));
  // « escape game entre amis » : « amis » n'ajoute ni bars ni boîtes quand une activité est demandée.
  if (["activité", "musée & expo", ...GF_ACTIVITES].some(a)) {
    const sansAmis = n.replace(/\b(entre|avec( des| les)?) (amis|potes)\b/g, " ");
    hit = hit.filter((c) => c.label !== "festif" || c.w.test(sansAmis));
  }
  // « bowling » : aucune fiche n'en parle. On le dit, et on montre d'autres activités.
  const manque = P.length ? hit.find((c) => GF_ACTIVITES.includes(c.label) && !P.some((p) => c.txt.test(norm(`${p.summary || ""} ${p.name} ${p.note || ""}`)))) : null;
  if (manque) hit = [...hit.filter((c) => c !== manque && c.label !== "activité"), { w: manque.w, label: "activité", must: 1, sortie: 1, test: (p) => /Activité|Stand-up/.test(gfKind(p)) }];
  if (a("jazz")) hit = hit.filter((c) => c.label !== "boîtes & clubs");
  if (a("boîtes & clubs")) hit = hit.filter((c) => c.label !== "soirée" && c.label !== "festif");
  if (a("savoyard")) hit = hit.filter((c) => c.label !== "fondue");
  // « activité en couple », « quoi faire à deux » : des activités d'abord, « romantique » ne les écarte pas.
  if ((/activit/.test(n) || hit.some((c) => c.pluie)) && (a("romantique") || /\ba deux\b/.test(n))) hit = [...hit.filter((c) => c.label !== "romantique" && c.label !== "activité"),
    { w: /activit|faire|sortie/, label: "activité", must: 1, sortie: 1, test: (p) => /Activité|Stand-up/.test(gfKind(p)), plus: (p) => (/couple|amoureu|romanti/.test(gfDit(p)) ? 3 : 0) }];
  // Un style de musique qu'aucune fiche ne mentionne : on le dit, et on montre où sortir.
  const styles = hit.filter((c) => c.style && P.length && !P.some(c.test)), style = styles.map((c) => c.label).join(", ");
  if (style) {
    hit = hit.filter((c) => !styles.includes(c));
    if (!hit.some((c) => c.env || c.must || c.cat)) hit.push(GF_CONCEPTS.find((c) => c.label === "boîtes & clubs"));
  }
  // Avec les parents et une autre envie précise (« italien ») : on garde seulement le calme.
  const parents = hit.some((c) => c.parents);
  if (parents && hit.some((c) => !c.parents && (c.must || c.cat))) hit = hit.filter((c) => !c.parents);
  const calme = (GF_CALME.test(n) || parents) && !hit.some((c) => /soirée|festif|boîtes/.test(c.label));
  // « resto anniversaire », « anniversaire de ma femme » : un repas, pas un bowling.
  const repas = /resta?u|\bresto|\bdiner\b|\bdejeuner\b|\bmanger\b/.test(n.replace(/petit.dejeuner/g, ""));
  const couple = /amoureu|romanti|\bfemme\b|\bmari\b|\bcopine\b|\bcopain\b|\bcheri|en couple/.test(n);
  // « anniversaire » seul (sans « jeux », « activité », « en groupe »…) : on fête autour d'une table.
  const anniTable = /anniversaire/.test(n) && !/activit|\bjeux\b|en groupe|insolite|bowling|karaoke|escape|billard|\bverre\b|\bbar\b|soiree|\bfete|danse/.test(n);
  if (/anniversaire/.test(n) && (repas || couple || anniTable)) {
    hit = hit.filter((c) => c.label !== "activité" || c.w.test(n.replace(/anniversaire/g, "")));
    if (couple && !hit.some((c) => c.label === "romantique")) hit.push(GF_CONCEPTS.find((c) => c.label === "romantique"));
  }
  // « anniversaire de ma mère », « entre amis » : on trie (voir plus bas), « amis » ne réduit pas aux lieux festifs.
  const anni = /anniversaire/.test(n) && (anniTable || repas);
  const amis = anni && /\b(amis|amies|potes|copains|copines)\b/.test(n);
  const famille = anni && !amis && /\b(mere|maman|pere|papa|parents|grand.?mere|grand.?pere|mamie|papi|famille)\b/.test(n);
  if (amis) hit = hit.filter((c) => c.label !== "festif" || c.w.test(n.replace(/\b(amis|potes)\b/g, "")));
  // « expo », « musée » : des activités, les musées et expos d'abord (jamais le « Café des Musées »), puis les autres
  // sorties culturelles ; avec des enfants, les activités pour enfants suivent.
  let peuMusees = false;
  const expo = hit.find((c) => c.label === "musée & expo");
  if (expo && !repas && !hit.some((c) => c.label !== "activité" && c !== expo && (c.env || c.cat || c.jardin)) && P.some((p) => /Activité/.test(gfKind(p)))) {
    const musee = expo.txt;
    peuMusees = P.filter((p) => /Activité/.test(gfKind(p)) && musee.test(gfDit(p))).length < 4;
    hit = hit.map((c) => (c === expo ? { w: c.w, label: c.label, must: 1, sortie: 1, test: (p) => /Activité/.test(gfKind(p)) && !/cocktail|alcool/.test(gfDit(p)), tag: (p) => musee.test(gfDit(p)), plus: (p) => (musee.test(gfDit(p)) ? 12 : /histoire|culture|illusion|\bart\b|fables/.test(gfDit(p)) ? 4 : /immersi/.test(gfDit(p)) ? 1 : 0) }
      : c.label === "enfants / famille" ? { ...c, bonus: 1 } : c));
  }
  // « resto … » ou « dîner … » : pas de café, glacier ni activité, sauf si on les demande aussi.
  const jardin = hit.some((c) => c.jardin) && !hit.some((c) => /un verre|café|bar à vin|brunch/.test(c.label));
  // « déjeuner en terrasse » : toujours un repas (restaurant ou rooftop), jamais un glacier.
  const enTerrasse = /\b(diner|dejeuner|manger)\b/.test(n.replace(/petit.dejeuner/g, "")) && hit.some((c) => c.label === "terrasse & vue");
  let table = (repas || anniTable || parents || jardin || non.sans.some((s) => s.mange) || (couple && /anniversaire/.test(n))) && !hit.some((c) => /activité|bowling|karaoké|escape|billard|cinéma|musée|réalité|glace|un verre|café|soirée|boîtes|stand-up|brunch|sucré/.test(c.label) || (!enTerrasse && /terrasse/.test(c.label)))
    && (enTerrasse ? (p) => gfManger(p) || (/Rooftop/.test(gfKind(p)) && !/Bar|verre|Café|Glacier/.test(gfKind(p))) : GF_ENVIES.find((f) => f.id === "e:manger").test);
  // « 16e », « 1er », « 16eme » ou un code postal « 75016 »
  const arr = ((n.match(/\b(\d{1,2})\s*(e|eme|er)\b/) || [])[1] || (n.match(/\b750(\d\d)\b/) || [])[1] || "").replace(/^0/, "") || undefined;
  const lieux = n.replace(GF_SUDOUEST, " ");
  const sect = GF.city === "paris" && !arr ? GF_SECTS.find((s) => s.w.test(lieux)) || GF_QUARTIERS.find((s) => s.w.test(lieux)) || gfQuartierPresque(lieux) : null;
  const needPos = dits.includes("near") && !S.me;
  const pres = dits.includes("near"), ouvert = dits.includes("open"), soir = dits.includes("soir") && GF_QUICK.find((f) => f.id === "soir");
  // « afterwork ce soir » : ouvert entre 18h et 21h.
  const cesoir = (p) => { if (!/after.?work/.test(n)) return gfOpenSoir(p); const w = ohWall(new Date(), OH_TZ[GF.city] || null); return !!openState(p, { day: w.day, m: Math.min(Math.max(w.m, 1140), 1260) })?.open; };
  // Sans horaires : montrées à la suite seulement quand un type de lieu est demandé.
  const typee = () => !!table || hit.some((c) => c.env || (c.cat && !/terrasse|chaleureux|léger/.test(c.label)) || (c.must && !c.diete && !c.maxPrice && c.label !== "ouvert tard"));
  const horaire = (p) => (!ouvert && !soir) || (hasOh(p)
    ? (!ouvert || !!openState(p)?.open) && (!soir || (soir.type(p) && cesoir(p)))
    : typee() && (!soir || soir.type(p)));
  const act = hit.some((c) => /^(activité|musée & expo|parc d'attractions)$/.test(c.label));
  // « Près de moi » : à moins de 2 km ; s'il n'y en a aucune, les plus proches (« loin »), avec leur distance.
  // « pot de départ », « un verre en groupe » : des bars, pas un comedy club qui sert à boire.
  const pot = hit.some((c) => c.label === "un verre") && /\bpots?\b|en groupe/.test(n);
  const juger = (loin) => (needPos ? [] : P).filter((p) => !p.closed && (!table || table(p)) && horaire(p)
    && (!pres || (p.lat && (loin || distM(S.me, p) < 2000)))
    && (!pot || !/Activité|Stand-up/.test(gfKind(p)))
    && (!famille || !/Burger|Street|Sandwich|Deli|Fast/.test(gfKind(p)))
    && (!calme || !gfBruyant(p)) && !non.sans.some((s) => s.out(p))).map((p) => {
    let sc = 0, hors = false; const why = []; const txt = norm(`${p.summary || ""} ${p.name} ${p.note || ""} ${p.comment || ""} ${(p.friends || []).map((f) => f.comment || "").join(" ")}`);
    for (const c of hit) {
      let ok = false;
      if (c.flag) { if (p[c.flag]) ok = true; else sc -= 99; }
      if (c.no && c.no.test(`${p.cat || ""} ${p.cuisine || ""}`)) continue;
      if (c.env) { const e = GF_ENVIES.find((f) => f.id === c.env).test(p); if (e) { ok = true; sc += e - 1; } }
      if (c.cat && c.cat.test(`${p.cat || ""} ${p.cuisine || ""}`)) ok = true;
      if (c.txt && c.txt.test(txt)) { ok = true; sc += 1; }
      if (c.test && c.test(p)) ok = true;
      if (c.price && p.price >= c.price) ok = true;
      if (c.prec && gfIsPrec(p)) ok = true;
      if (c.maxPrice) { if (p.price && p.price <= c.maxPrice) { ok = true; sc += (c.maxPrice - p.price) * 0.6; } else sc -= 2; }
      if (ok) { sc += 3 + (c.plus ? c.plus(p) : 0); why.push(c.label); } else if (c.must) hors = true;
    }
    if (hors) sc -= 99;
    if (non.sans.some((s) => s.veg) && GF_VEGE.test(gfDit(p))) sc += 4;
    const tout = hit.every((c) => c.bonus || why.includes(c.label));
    if (!ailleurs && arr && String(p.arr) !== arr) sc -= 99;
    if (!ailleurs && sect && !gfInSect(p, sect)) sc -= 99;
    if (!hit.length && gfDebut(txt, n)) sc += 3;
    if (!hit.length && (arr || sect || table || non.sans.length)) sc += 3;
    if (calme && /\bcalme|cosy|intim|tamis|feutre|paisible/.test(txt)) sc += hit.length ? 1 : 3;
    if (dits.length && (!hit.length || why.length)) sc += 3 + (pres ? Math.max(loin ? 0 : -9, 2 - distM(S.me, p) / 1000) : 0);
    if (anni) {
      const d = `${gfDit(p)} ${txt}`;
      if (/anniversaire/.test(d)) sc += 40;
      if (amis) { if (/festi|ambiance|convivial|partag|tapas|groupe|privatis/.test(d)) sc += 8; if (/festif|Tapas/.test(gfKind(p))) sc += 6; }
      else if (!couple) {
        if (!gfBruyant(p) && /calme|classique|tradition|institution|famil|romanti|intim|cosy|bistrot|chaleur/.test(d)) sc += famille || !hit.length ? 6 : 2;
        if (famille && /Français/.test(p.cat || "")) sc += 2;
      }
    }
    const fond = sc; // la pertinence, sans les petits bonus
    if (p.photo) sc += 0.3; if (p.mark) sc += 0.5;
    return { p, sc, fond, why: why.filter((l) => !hit.some((c) => c.label === l && c.tag && !c.tag(p))), tout };
  // « près de moi » : la distance d'abord.
  // Les parcs d'attractions (loin de Paris) à la fin, sauf si on les demande.
  }).filter((x) => x.sc >= 3).sort((a, b) => (hit.some((c) => c.label === "parc d'attractions") ? 0 : gfParc(a.p) - gfParc(b.p)) || (ouvert || soir ? hasOh(b.p) - hasOh(a.p) : 0) || (pres ? (gout ? gfRangSucre(a.p) - gfRangSucre(b.p) : 0) || distM(S.me, a.p) - distM(S.me, b.p) : 0) || (act ? gfLoinAct(a.p) - gfLoinAct(b.p) : 0) || b.fond - a.fond || gfMien(b.p) - gfMien(a.p) || b.sc - a.sc);
  let loin = false, ailleurs = false;
  const chercher = () => {
    let r = juger(false); loin = false;
    if (pres && !r.length) { r = juger(true).sort((a, b) => distM(S.me, a.p) - distM(S.me, b.p)).slice(0, 10); loin = r.length > 0; }
    return r;
  };
  let res = chercher(), sansVin = false, sansHH = false;
  // « resto sans gluten » : si seul un café le propose, on le montre plutôt que rien.
  if (!res.length && table && hit.some((c) => c.diete || c.label === "boulangerie")) { table = false; res = chercher(); }
  // Aucune fiche d'ici ne parle de happy hour : on le dit, et on montre où boire un verre.
  if (hit.some((c) => c.label === "happy hour") && !P.some((p) => /happy ?hour/.test(gfDit(p)))) {
    hit = hit.filter((c) => c.label !== "happy hour");
    if (!hit.some((c) => c.label === "un verre")) hit.push({ label: "un verre", env: "e:verre", must: 1 });
    res = chercher(); sansHH = true;
  }
  // Aucun bar à vin ici : on le dit, et on montre des bars (de vrais bars, pas un café qui sert des cocktails).
  if (hit.some((c) => c.label === "bar à vin") && !res.some((x) => x.why.includes("bar à vin"))) {
    const verre = GF_ENVIES.find((f) => f.id === "e:verre").test;
    hit = hit.map((c) => (c.label === "bar à vin" ? { label: "un verre", test: (p) => verre(p) === 2 } : c));
    res = chercher().filter((x) => x.why.includes("un verre")); sansVin = res.length > 0;
  }
  // Le plat existe mais pas à ce prix (« pizza à 10 balles ») : on le montre, en le disant.
  let prix = false;
  if (!res.length && hit.some((c) => c.maxPrice) && hit.some((c) => c.must)) {
    hit = hit.filter((c) => !c.maxPrice); res = chercher(); prix = res.length > 0;
  }
  // Rien dans l'arrondissement ou le quartier demandé : les adresses les plus proches de son centre, en le disant.
  let horsZone = "";
  const zones = sect ? sect.arr : arr && GF_CENTRES[arr - 1] ? [+arr] : [];
  if (!res.length && !needPos && !pres && GF.city === "paris" && zones.length) {
    const c = zones.reduce((s, k) => [s[0] + GF_CENTRES[k - 1][0] / zones.length, s[1] + GF_CENTRES[k - 1][1] / zones.length], [0, 0]);
    const d = (p) => distM({ lat: c[0], lng: c[1] }, p);
    ailleurs = true;
    res = chercher().filter((x) => x.p.lat).sort((a, b) => b.tout - a.tout || d(a.p) - d(b.p)).slice(0, 20);
    if (res.length) horsZone = `Rien ${sect ? `côté ${sect.label}` : `dans le ${arr === "1" ? "1er" : `${arr}e`}`} : voici les plus proches.`;
  }
  // Plusieurs envies (« un verre pas cher ouest ») : seulement les adresses qui les respectent toutes. S'il n'y en a
  // aucune, on le dit franchement au lieu d'afficher des burgers sous « un verre » (jugement du 23/12/2026).
  const tous = res.filter((x) => x.tout), partiel = hit.length > 1 && !tous.length && res.length > 0;
  // Régime demandé (et « sans … ») : vaut aussi pour les adresses trouvées autrement (par un mot du nom).
  const regimes = hit.filter((c) => c.diete);
  // Sorties, expos, bars cachés : un mot du nom ne ramène pas d'autres adresses (« Café des Musées », « Caché »).
  const seuls = hit.filter((c) => c.sortie || c.cache);
  const strict = regimes.length || non.sans.length || seuls.length ? (p) => regimes.every((c) => (c.flag ? !!p[c.flag] : c.test(p))) && seuls.every((c) => c.test(p)) && !non.sans.some((s) => s.out(p)) : null;
  // Aucune fiche d'ici ne le mentionne : on le dit, au lieu de « rien trouvé » ou de tous les restos.
  const absents = hit.filter((c) => c.must && (c.diete || /bière|musique live|jazz|boulangerie|à volonté|moules|escargots|savoyard|marché de Noël/.test(c.label)) && !P.some((p) => (c.flag ? p[c.flag] : c.test(p))));
  const pasDit = !res.length && !needPos ? absents.map((c) => c.label).join(", ") : "";
  const verifier = res.length && regimes.length ? regimes.map((c) => c.label).join(", ") : "";
  // « brunch à volonté » : les fiches qui le disent d'abord ; s'il y en a moins de 3, les autres suivent, en le disant.
  let liste = hit.length > 1 && tous.length ? tous : res, peu = "";
  if (hit.length > 1 && hit.some((c) => c.label === "à volonté") && liste.length && liste.length < 3) {
    const avec = hit; hit = hit.filter((c) => c.label !== "à volonté");
    const vus = new Set(liste.map((x) => x.p)), suite = chercher().filter((x) => x.tout && !vus.has(x.p));
    hit = avec; if (suite.length) { liste = [...liste, ...suite]; peu = "Peu de fiches disent « à volonté » : elles sont en tête, les autres suivent."; }
  }
  // « déjeuner rapide », « sandwich » : on alterne les genres (pas que des burgers en tête).
  if (!pres && hit.some((c) => c.label === "sur le pouce")) liste = gfAlterne(liste);
  // Moins de 3 résultats avec plusieurs envies : sans la plus restrictive (celle dont le retrait en montre le plus).
  const large = () => {
    const avec = hit, avant = loin, criteres = hit.filter((c) => !c.diete && !c.bonus);
    let mieux = [];
    if (criteres.length > 1) for (const c of criteres) {
      hit = avec.filter((x) => x !== c);
      const r = chercher().filter((x) => x.tout);
      if (r.length > mieux.length) mieux = r;
    }
    hit = avec; loin = avant;
    return mieux;
  };
  if (peuMusees && liste.length) peu = "Peu de musées dans Cozy Spots pour l'instant : voici aussi d'autres activités.";
  const avert = (manque ? `Pas encore ${/^[aeiouy]/.test(manque.label) ? "d'" : "de "}${manque.label} dans Cozy Spots : voici d'autres activités.` : "") || peu || (sansSalade ? "Aucune fiche ne mentionne encore « salade » : voici ce qui s'en approche." : style ? `Le style « ${style} » n'est pas encore indiqué sur les fiches : voici où sortir.` : "");
  return { act, res: liste, large, horsZone, style: avert, partiel, needPos, strict, pasDit, verifier, loin, pres, sansVin, sansHH, prix, labels: [...dits.map((id) => GF_QUICK.find((f) => f.id === id).label), ...hit.map((c) => c.label), ...non.sans.map((s) => `sans ${s.label}`), ...(anni ? ["anniversaire"] : []), ...(calme ? ["sans soirées ni stand-up"] : []), ...(sect ? [sect.label] : arr ? [arr === "1" ? "1er" : `${arr}e`] : [])] };
}

// Centre de chaque arrondissement (1er à 20e) : « les plus proches » quand il n'y a rien dedans.
const GF_CENTRES = [[48.862, 2.336], [48.868, 2.343], [48.863, 2.36], [48.854, 2.357], [48.845, 2.35], [48.849, 2.333], [48.856, 2.312], [48.873, 2.312], [48.877, 2.337], [48.876, 2.361],
  [48.859, 2.38], [48.84, 2.388], [48.83, 2.362], [48.829, 2.327], [48.84, 2.293], [48.861, 2.275], [48.887, 2.307], [48.892, 2.348], [48.887, 2.385], [48.863, 2.398]];
// « 15 personnes » : le nombre ne change rien à la recherche.
const GF_PERSONNES = /\b(?:(?:pour|a|de) )?\d{1,3} ?(?:personnes?|pers)\b/g;
// Un genre après l'autre (burger, street food, deli, burger…), en gardant l'ordre dans chaque genre.
function gfAlterne(L) {
  const g = new Map();
  for (const x of L) { const k = x.p.cuisine || x.p.cat || ""; if (!g.has(k)) g.set(k, []); g.get(k).push(x); }
  const files = [...g.values()], out = [];
  for (let i = 0; out.length < L.length; i++) for (const f of files) if (i < f.length) out.push(f[i]);
  return out;
}
// Ses adresses (ajoutées, testées, en envie) passent devant à pertinence égale.
const gfMien = (p) => (p.tested || p.want || String(p.id).startsWith("u-") ? 1 : 0);
const GF_SANS_VIN = "Pas de bar à vin repéré ici, voici des bars.";
const GF_LOIN = "Rien à moins de 2 km : voici les plus proches.";
const GF_PRIX = "Rien à ce prix-là : voici les autres adresses.";
const GF_SANS_HH = "Les happy hours ne sont pas encore indiqués : voici où boire un verre.";
const gfPasDit = (quoi) => `<p class="qnote"><b>Pas encore indiqué sur les fiches</b> : ${esc(quoi)}.</p>`;
const gfStyle = (phrase) => `<p class="qnote"><b>${esc(phrase)}</b></p>`;
const gfPlusLarge = (L, carte) => (L.length ? `<div class="subhead" style="--sc:var(--muted)"><h3>Plus large :</h3><i></i></div><div class="cards">${L.slice(0, 20).map(carte).join("")}</div>` : "");
const gfVerifier = (quoi) => `<p class="qnote">Seulement les fiches qui mentionnent « ${esc(quoi)} » : vérifie sur place avant d'y aller.</p>`;

// Dans « Autour de Tel-Aviv » / « Autour de Jérusalem », la ville de chaque adresse est écrite en clair.
function gfTownTag(p) {
  if (!/^Autour de (Tel-Aviv|Jérusalem)$/.test(gfZone(p))) return "";
  let t = String(p.city || "").trim();
  if (!t || /tel ?aviv|j[ée]rusal/i.test(t)) t = (String(p.address || "").match(GF_TLV_TOWNS) || String(p.address || "").match(GF_JER_TOWNS) || [""])[0];
  return t ? `<div class="town"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 5-8 12-8 12s-8-7-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg> ${esc(t)}</div>` : "";
}
// Photos d'illustration : dans une même page, deux adresses ne montrent jamais la même (vidé à chaque dessin de la page).
let GF_STOCK_VUS = new Set();
function gfStockUnique(p) {
  const tot = stockList(p).length;
  let n = 0, u = stockOf(p, 0);
  while (GF_STOCK_VUS.has(u) && n < tot) u = stockOf(p, ++n);
  GF_STOCK_VUS.add(u);
  return u;
}
function gfCard(p, why, m, quand) {
  const addr = p.address ? " · " + esc(String(p.address).replace(/,?\s*750\d\d Paris$/, "")) : "";
  return `<button class="pcard${p.closed ? " gone" : ""}" data-gf-id="${esc(p.id)}"><div class="ph" ${gfBg(gfGoodPhoto(p.photo) ? p.photo : gfStockUnique(p))}></div>
    <div style="min-width:0"><b>${esc(p.name)}</b><small>${esc(gfCuis(p) || p.cat || "")}${addr}</small>${gfTownTag(p)}
    <div class="tags">${window.Partenaires && window.Partenaires.badge(p) ? `<span class="tag">Partenaire</span>` : ""}${m != null ? `<span class="tag near">${fmtDist(m)} · ${tripLabel(m)}</span>` : ""}${quand ? (quand.ouvre(p) ? `<span class="tag open">${esc(quand.txt)}</span>` : "") : ohTag(p)}${p.price ? `<span class="tag">${"€".repeat(p.price)}</span>` : ""}${p.tested ? '<span class="tag ok">Testé</span>' : ""}${p.kasher ? '<span class="tag k">Kasher</span>' : ""}${p.halal ? '<span class="tag h">Halal</span>' : ""}</div>
    ${why && why.length ? `<div class="why"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg> ${esc(why.join(" · "))}</div>` : ""}</div>${p.want ? '<span class="heart" aria-label="Envie">' + HEART + '</span>' : ""}</button>`;
}
function gfGrouped(items) {
  const g = {};
  items.forEach((p) => { const k = gfGroup(p); (g[k] = g[k] || []).push(p); });
  return Object.entries(g).sort((a, b) => gfCord(a[0]) - gfCord(b[0])).map(([cat, arr], i) =>
    `<div class="subhead pill" style="--sc:${GF_PAL[i % GF_PAL.length]}"><h3>${esc(cat)}</h3><span>${arr.length}</span><i></i></div><div class="cards">${arr.map((p) => gfCard(p)).join("")}</div>`).join("");
}

const gfDark = () => { const t = store.get("theme", ""); return t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches; };
// « Ce matin / Ce midi / Cet après-midi / Ce soir à Paris » selon l'heure (avant : « Ce soir » à toute heure).
function gfKick(c) {
  if (c.other) return c.kick;
  const h = Math.floor(ohWall(new Date(), OH_TZ[c.id] || null).m / 60);
  // Une recherche « ce soir » affichée : le titre ne dit pas « Ce matin » au-dessus.
  if (/\bce soir\b/i.test(GF.list?.q || GF.list?.wish || "") || GF.list?.quick?.includes("soir")) return `Ce soir à ${c.name}`;
  const when = h >= 5 && h < 11 ? "Ce matin" : h >= 11 && h < 14 ? "Ce midi" : h >= 14 && h < 18 ? "Cet après-midi" : "Ce soir";
  return `${when} à ${c.name}`;
}
// Les adresses sont là (ou le chargement est fini) : avant, on n'affiche ni compte, ni filtres, ni « Bons plans ».
const gfPret = () => !!(S.base?.length || S.charge);
function gfHero() {
  const c = gfCity();
  // Photo du haut en WebP (2 fois plus légère, même rendu) : c'est elle que Google mesure pour « le plus gros élément affiché ».
  // « nuit » est une rue de Paris : jamais sur une autre ville (sa propre photo, sinon le fond uni).
  const img = GF.city === "paris" ? `images/cities/${GF.prec ? "nuit" : "paris"}.webp` : c.other ? "" : `images/cities/${GF.city}.webp`;
  // Même compte que « Choisir vite » : toutes les adresses de la ville (restos, Précieuses, sorties), sans doublon.
  // À Paris, même compte que l'accueil (« Près de 800 ») : les adresses dans Paris même, pas la banlieue ni les soirées
  // sans lieu fixe. Avant, la pastille disait « Paris 821 » juste au-dessus de « Près de 800 » (jugement du 23/12/2026).
  const n = (id) => GF.prec ? S.places.filter((p) => gfCityOf(p) === id && gfOuvert(p) && gfIsPrec(p)).length : gfQuickPool(id).filter((p) => id !== "paris" || /^\d+$/.test(gfZone(p))).length;
  // Bouton « Amis » écrit en toutes lettres (22/12/2026, Tullio : trop caché en simple icône ; sans compte il mène à la création du compte).
  // Réglages (compte, notifications, thème, supprimer le compte) : bouton engrenage, à la place de l'ancien bouton lune
  // (le mode sombre se choisit dans Réglages). Sans lui, les Réglages n'étaient visibles que sur l'onglet Carte (22/12/2026).
  return `<header class="gf-hero${img ? "" : " gf-uni"}" ${img ? `style="background-image:url('${img}')"` : ""}>
    <div class="gtop"><div class="brand"><small>${GF.prec ? "Les Précieuses" : esc(gfKick(c))}</small><h1>Cozy Spots</h1></div>
    <div class="acts"><button class="ibtn fr-btn amis" data-open-friends aria-label="Mes amis"><svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg><span>Amis</span>${window.Social && window.Social.badgeHtml ? window.Social.badgeHtml() : ""}</button><button class="ibtn" data-share-app aria-label="Envoyer l'appli"><svg viewBox="0 0 24 24"><path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg></button>
    <button class="ibtn" data-open-settings aria-label="Réglages"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></button>
    <a class="ibtn add" href="#ajouter" aria-label="Ajouter"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></a></div></div>
    <div class="cities">${gfShown().map((x) => `<button class="city ${x.id === GF.city ? "on" : ""}" data-gf-city="${x.id}" aria-pressed="${x.id === GF.city}">${esc(x.name)}${gfPret() && (S.base?.length || n(x.id)) ? `<b>${n(x.id)}</b>` : ""}</button>`).join("")}<button class="city edit" data-gf-cities aria-label="Choisir les villes affichées">${gfHidden().size ? `+${gfHidden().size} masquée${gfHidden().size > 1 ? "s" : ""}` : '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg> Villes'}</button></div>
    <span class="credit">${esc(img ? GF_CREDIT[GF.prec && GF.city === "paris" ? "nuit" : GF.city] || "" : "")}</span>
    <label class="gsearch"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="gfQ" type="search" enterkeyhint="search" autocapitalize="off" autocorrect="off" placeholder="Resto, envie…" value="${esc(GF.list?.q || "")}"></label>
  </header>`;
}

// Autour de moi : les adresses les plus proches, toutes listes confondues (seulement les Précieuses en mode Précieuses).
function gfNear() {
  if (!S.me) return [];
  // Un lieu rangé dans deux listes (ex. Le Roof dans Paris et dans les Précieuses) ne sort qu'une fois.
  const vus = new Set();
  return (GF.prec ? gfPool() : S.places).filter((p) => gfVisible(p) && !p.closed && p.list !== "pending" && (!GF.openOnly || !hasOh(p) || openState(p)?.open))
    .map((p) => ({ p, m: distM(S.me, p) })).filter((x) => x.m != null).sort((a, b) => a.m - b.m)
    .filter((x) => { const k = norm(x.p.name).replace(/[^a-z0-9]/g, "") + "|" + (x.p.arr || norm(x.p.address).replace(/[^a-z0-9]/g, "").slice(0, 24)); if (vus.has(k)) return false; vus.add(k); return true; });
}
function gfNearSec() {
  const N = gfNear().filter((x) => x.m < 1500 && (!GF.openOnly || hasOh(x.p))).slice(0, 8);
  if (!S.me) return `<section class="sec"><button class="near-cta" data-gf-near><span class="pin"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12h3"/><path d="M19 12h3"/><path d="M12 2v3"/><path d="M12 19v3"/><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3"/></svg></span><span><b>Autour de moi</b><small>Localise-toi pour voir les bonnes adresses à côté</small></span><i>›</i></button></section>`;
  return `<section class="sec"><div class="sec-h"><h2>Autour de moi</h2><button class="all" data-gf-near>${N.length ? "Tout voir ›" : "Actualiser ›"}</button></div>
    ${N.length ? `<div class="cards">${N.slice(0, 4).map((x) => gfCard(x.p, null, x.m)).join("")}</div>` : `<p class="none" style="margin:0">Rien à moins de 1,5 km. Touche « Actualiser » pour voir les plus proches.</p>`}</section>`;
}
// Est-on toujours sur la page où on était ?
const gfMemePage = () => { const l = GF.list, p = GF.prec, v = S.view; return () => GF.list === l && GF.prec === p && S.view === v; };
function gfOpenNear() {
  const go = () => gfOpen({ near: 1 });
  // Position récente (ou suivie en continu) : pas de nouvelle demande à iOS.
  if (S.me && Date.now() - S.me.t < 2 * 60000 && (S.me.acc || 9999) <= 100) return go();
  toast("Je te localise…");
  // Passé sur une autre page pendant l'attente : on n'y revient pas de force.
  const ici = gfMemePage();
  locateMe(true).then(() => { if (ici()) go(); }).catch(() => {});
}

/* ---------- Choisir vite : filtres rapides (combinables) ----------
   Avec près de 800 adresses à Paris, on aide à trancher en un geste : ouvert maintenant, ce soir, près de moi,
   en amoureux, pas cher, en terrasse. Plusieurs filtres s'additionnent (ex. « Ce soir » + « Pas cher »). */
// « Ce soir » = ouvert à un moment entre maintenant (19h s'il est plus tôt) et 2h du matin, à l'heure de la ville
// affichée. Une boîte qui n'ouvre qu'à 23h30 en fait partie (sa carte dit « Fermé · ouvre à 23h30 »). Avant 2h, c'est
// encore la soirée de la veille. Minutes comptées depuis le début de ce jour-là (2h du matin = 1560).
const gfSoir = () => { const w = ohWall(new Date(), OH_TZ[GF.city] || null); return w.m < 120 ? { day: (w.day + 6) % 7, de: w.m + 1440, a: 1560 } : { day: w.day, de: Math.max(w.m, 1140), a: 1560 }; };
// Les créneaux de la veille, du jour et du lendemain (« 00:30-07:00 » rangé au dimanche, c'est samedi soir).
// Avant 5h, la nuit n'est pas finie : ce qui est ouvert à l'instant en fait aussi partie (boîte à 3h).
const gfOpenSoir = (p) => { if (!hasOh(p)) return false; if (ohWall(new Date(), OH_TZ[GF.city] || null).m < 300 && openState(p)?.open) return true; const { day, de, a } = gfSoir(); return [-1, 0, 1].some((j) => ohSpans(p.oh[(day + j + 7) % 7]).some(([d, f]) => d + j * 1440 < a && f + j * 1440 > de)); };
const gfTxt = (p) => norm(`${p.summary || ""} ${p.name} ${p.note || ""} ${p.comment || ""}`);
const GF_QUICK = [
  { id: "open", label: "Ouvert maintenant", hours: 1, test: (p) => openState(p)?.open },
  { id: "soir", label: "Ce soir", hours: 1, type: (p) => !/Petit-déjeuner|Brunch|Café|Pâtisserie|Glacier|Salon de thé|Activité/.test(`${p.cat} ${p.cuisine || ""}`), test: (p) => GF_QUICK[1].type(p) && gfOpenSoir(p) },
  { id: "near", label: "Près de moi" },
  { id: "love", label: "En amoureux", test: (p) => !/Burger|Street|Sandwich|Deli|Fast|Stand-up|Activité/.test(`${p.cat} ${p.cuisine || ""}`)
    && /romanti|intimi|intime|amoureu|tete a tete|en couple|en amoureux|bougie|tamise|feutre|lumiere douce|date\b/.test(gfTxt(p)) },
  { id: "cheap", label: "Pas cher", test: (p) => p.price === 1 },
  { id: "out", label: "En terrasse", test: (p) => /Rooftop/.test(p.cat) || /terrasse|rooftop|jardin|peniche|en plein air|bord de l.eau|patio/.test(gfTxt(p)) },
];
/* Envie : ce qu'on veut faire, toutes listes confondues (restos, Précieuses, sorties). Un seul choix à la fois.
   (22/12/2026, Tullio : impossible de trouver un café ou un endroit pour boire un verre dans l'Ouest ; les bars
   étaient rangés par cuisine, ex. Monsieur Bleu en « Français », ou à part dans « Sorties » et les Précieuses.)
   test() rend 2 quand c'est le type même du lieu (bar, café…), 1 quand c'est son résumé qui le dit : les vrais bars d'abord. */
const gfKind = (p) => `${p.cat || ""} ${p.cuisine || ""}`;
// Ferme à minuit ou plus tard, ou ouvre après minuit (« 00:30-07:00 »), un des jours de la semaine.
const gfLate = (p) => hasOh(p) && p.oh.some((d) => ohSpans(d).some(([a, e]) => e >= 1440 || a < 240));
const GF_ENVIES = [
  { id: "e:manger", label: "Manger", test: (p) => (p.list !== "sorties" || p.cat === "Resto festif") && !/Soirée|Boire un verre|Rooftop|Stand-up|Activité|À tester|Bar à cocktails|Café|Salon de thé|Pâtisserie|Glacier/.test(gfKind(p)) ? 2 : 0 },
  { id: "e:cafe", label: "Un café", test: (p) => /Café|Salon de thé|Brunch|Pâtisserie|Petit-déjeuner/.test(gfKind(p)) ? 2
    : /coffee|cafe de specialite|cafe de quartier|cafe.restaurant|caffe\b|salon de the|torref|barista/.test(gfTxt(p)) ? 1 : 0 },
  { id: "e:verre", label: "Un verre", test: (p) => /Bar|Boire un verre|Rooftop|Tapas/.test(gfKind(p)) ? 2
    : /cocktail|bar a vins?|bar a manger|piano.bar|\bpub\b|rooftop|apero|mixolog|caviste|vins? nature|happy hour|siroter/.test(gfTxt(p))
      || (gfLate(p) && /brasserie|bistrot|\bbar\b|branche|festi|ambiance|terrasse/.test(gfTxt(p)) && !/Burger|Street|Sandwich|Deli|Fast/.test(gfKind(p))) ? 1 : 0 },
  { id: "e:fete", label: "Faire la fête", test: (p) => /Soirée|Resto festif|Stand-up/.test(gfKind(p)) ? 2
    : /festi|\bdj\b|danse|dancefloor|clubbing|boite de nuit|night.?club|karaoke|cabaret/.test(gfTxt(p)) ? 1 : 0 },
];
// Où : grands secteurs de Paris (arrondissements + villes collées). Un seul choix à la fois.
const GF_SECTS = [
  { id: "s:ouest", label: "Ouest", w: /\bouest\b/, arr: [7, 8, 15, 16, 17], towns: /Neuilly|Boulogne|Levallois|Issy|Saint-Cloud|Suresnes|Puteaux|Courbevoie|Défense|Rueil/i },
  { id: "s:centre", label: "Centre", w: /\bcentre\b|hyper.?centre/, arr: [1, 2, 3, 4, 5, 6] },
  { id: "s:nord", label: "Nord", w: /\bnord\b/, arr: [9, 10, 18, 19], towns: /Saint-Ouen|Clichy|Saint-Denis|Pantin|Aubervilliers/i },
  { id: "s:est", label: "Est", w: /\b(a|dans|vers) l[' ’]?est\b|\bparis[ -]est\b(?! (ce|une?|le|la)\b)|\best[ -](parisien|de paris)\b|^est$/, arr: [11, 12, 20], towns: /Montreuil|Vincennes|Bagnolet|Saint-Mandé|Romainville|Nogent/i },
  { id: "s:sud", label: "Sud", w: /\bsud\b/, arr: [13, 14], towns: /Montrouge|Ivry|Malakoff|Vanves|Gentilly|Kremlin|Charenton/i },
];
// Quartiers connus : « italien marais », « un verre à Montmartre », « chinois belleville » (arrondissements du quartier).
const GF_QUARTIERS = [
  { label: "Marais", w: /\bmarais\b/, arr: [3, 4] }, { label: "Saint-Germain", w: /saint.germain|st.germain/, arr: [6, 7] },
  { label: "Montmartre", w: /montmartre|abbesses/, arr: [18] }, { label: "Pigalle", w: /pigalle|sopi\b|south pigalle/, arr: [9, 18] },
  { label: "Bastille", w: /bastille/, arr: [4, 11, 12] }, { label: "Oberkampf", w: /oberkampf/, arr: [11] },
  { label: "Belleville", w: /belleville/, arr: [10, 11, 19, 20] }, { label: "Canal Saint-Martin", w: /canal|saint.martin/, arr: [10] },
  { label: "Batignolles", w: /batignolles/, arr: [17] }, { label: "Champs-Élysées", w: /champs|elysee/, arr: [8] },
  { label: "Opéra", w: /\bopera\b|grands boulevards/, arr: [2, 9] }, { label: "Quartier latin", w: /quartier latin|\blatin\b|mouffetard/, arr: [5] },
  { label: "Châtelet", w: /chatelet|les halles/, arr: [1, 2] }, { label: "Montparnasse", w: /montparnasse/, arr: [6, 14, 15] },
  { label: "Butte-aux-Cailles", w: /butte aux cailles/, arr: [13] }, { label: "Trocadéro", w: /trocadero|passy/, arr: [16] },
];
const gfInSect = (p, s) => { const z = gfZone(p); return /^\d+$/.test(z) ? s.arr.includes(+z) : !!(s.towns && s.towns.test(`${p.city || ""} ${p.address || ""}`)); };
const gfArrList = (s) => s.arr.map((n) => (n === 1 ? "1er" : n + "e")).join(", ");
// Toutes les adresses de la ville (restos, Précieuses, sorties), sans doublon d'une liste à l'autre.
function gfQuickPool(city = GF.city) {
  const seen = new Set();
  return S.places.filter((p) => gfCityOf(p) === city && gfVisible(p) && !p.closed && p.list !== "pending").filter((p) => {
    const k = norm(p.name).replace(/[^a-z0-9]/g, "") + "|" + (p.arr || "");
    if (seen.has(k)) return false; seen.add(k); return true;
  });
}
function gfQuickRes(on) {
  const F = GF_QUICK.filter((f) => on.includes(f.id) && f.test);
  const E = GF_ENVIES.find((f) => on.includes(f.id)), Z = GF.city === "paris" && GF_SECTS.find((s) => on.includes(s.id));
  // Filtre d'ouverture et type demandé : les adresses sans horaires restent, à la suite.
  const hrs = F.some((f) => f.hours);
  const passe = (p) => F.every((f) => (f.hours && E && !hasOh(p) ? !f.type || f.type(p) : f.test(p)));
  let R = gfQuickPool().filter((p) => passe(p) && (!Z || gfInSect(p, Z)))
    .map((p) => ({ p, m: S.me ? distM(S.me, p) : null, e: E ? E.test(p) : 0 })).filter((x) => !E || x.e);
  let loin = false;
  if (on.includes("near")) {
    R = R.filter((x) => x.m != null);
    const pres = R.filter((x) => x.m < 2000);
    loin = !pres.length && R.length > 0;
    R = loin ? R.sort((a, b) => a.m - b.m).slice(0, 10) : pres;
  }
  // « En amoureux » : un dîner plutôt qu'un café, une glace ou des ramens, quand il reste d'autres adresses.
  if (on.includes("love") && !(E && E.id === "e:cafe")) {
    const diner = R.filter((x) => !/Café|Glacier|Salon de thé|Pâtisserie|Épicerie/.test(gfKind(x.p)) && !/\bramen/.test(gfTxt(x.p)));
    if (diner.length) R = diner;
  }
  // Le type de lieu d'abord (un vrai bar avant un resto qui sert des cocktails), puis les plus proches si on connaît la position,
  // sinon les adresses avec photo et déjà testées d'abord.
  R.sort((a, b) => (hrs ? hasOh(b.p) - hasOh(a.p) : 0) || (loin ? a.m - b.m : 0) || (b.e - a.e) || (a.m != null && b.m != null ? a.m - b.m : 0) || (gfGoodPhoto(b.p.photo) - gfGoodPhoto(a.p.photo)) || (!!b.p.tested - !!a.p.tested));
  R.loin = loin;
  return R;
}
// Envie (e:) et secteur (s:) : un seul choix à la fois ; les autres filtres s'additionnent.
const gfNextQuick = (cur, id) => cur.includes(id) ? cur.filter((x) => x !== id) : [...cur.filter((x) => !(/^[es]:/.test(id.slice(0, 2)) && x.startsWith(id.slice(0, 2)))), id];
// Sur la page de résultats, un filtre qui mènerait à 0 adresse est grisé (jugement du 23/12/2026 : « Un verre · Ouest ·
// Pas cher » finissait sur une page vide). « Près de moi » sans position connue reste toujours touchable.
// Sans position, « Près de moi » ne compte pas : sinon tous les autres filtres étaient grisés.
const gfVide = (on, id) => { const reste = S.me ? on : on.filter((x) => x !== "near"); return reste.length && !on.includes(id) && !(id === "near" && !S.me) && !gfQuickRes(gfNextQuick(reste, id)).length; };
const gfChips = (arr, on, label, cls = "") => `<div class="qf ${cls}" role="group" aria-label="${label}">${arr.map((f) => { const v = gfVide(on, f.id);
  return `<button class="${on.includes(f.id) ? "on" : v ? "vide" : ""}" data-gf-quick="${f.id}" aria-pressed="${on.includes(f.id)}"${v ? ' aria-disabled="true"' : ""}>${esc(f.label)}</button>`; }).join("")}</div>`;
// Accueil : « Envie de » puis les filtres. Page de résultats : on ajoute « Où ? » (Paris).
const gfQuickBar = (on = [], full) => `${gfChips(GF_ENVIES, on, "Envie de", "env")}${full && GF.city === "paris" ? `<div class="qrow"><span>Où ?</span>${gfChips(GF_SECTS, on, "Où", "sect")}</div>` : ""}${gfChips(GF_QUICK, on, "Choisir vite")}`;
// Le nombre affiché doit être vrai (Tullio, 23/12 : « il faut pas mentir aux gens ») : à Paris, on ne compte que les
// adresses dans Paris même (avec un arrondissement), pas la banlieue ni les soirées sans lieu fixe. « Près de 800 »
// quand on est à moins de 10 % sous la centaine, sinon « Plus de 700 ».
function gfCountLabel(city = GF.city) {
  const P = gfQuickPool(city), n = city === "paris" ? P.filter((p) => /^\d+$/.test(gfZone(p))).length : P.length;
  if (n <= 100) return gfCount(n);
  const up = Math.ceil(n / 100) * 100, where = city === "paris" ? " à Paris" : "";
  return up - n <= up * 0.1 ? `Près de ${up} adresses${where}` : `Plus de ${Math.floor(n / 100) * 100} adresses${where}`;
}
// Envoyer toute une ville à un ami (26/12/2026, demande de Tullio) : un lien ?ville=<id>, que l'appli ou
// rejoindre.html ouvrent sur cette ville. Les adresses ajoutées à la main partent aussi (paramètre x) : nom, adresse,
// cuisine, position, site et Instagram seulement, jamais les notes, avis ou commentaires (2e étape, même jour).
// « près de 800 adresses » à Paris (même compte que l'accueil), le nombre exact ailleurs.
const gfVilleNb = (id) => (id === "paris" ? gfCountLabel(id).replace(/^P/, "p").replace(/ à Paris$/, "") : gfCount(gfQuickPool(id).length));
// Sans le filtre des villes masquées : un ami qui avait masqué la ville reçue la voit réapparaître (relecture #177).
const gfVilleIds = (city = GF.city) => { const base = new Set(S.base.map((p) => p.id)); return S.places.filter((p) => base.has(p.id) && gfCityOf(p) === city && !p.closed && p.list !== "pending"); };
// Mes adresses ajoutées à la main dans cette ville (pas celles des amis), 50 au plus pour garder un lien raisonnable.
const GF_VILLE_X = 50;
const gfVilleMiennes = (city = GF.city) => { const base = new Set(S.base.map((p) => p.id)); return S.places.filter((p) => !base.has(p.id) && !p.fromFriend && !p.hidden && gfCityOf(p) === city && !p.closed && p.list !== "pending"); };
// Ce qui voyage d'une adresse ajoutée à la main : rien de personnel.
const gfVilleX = (p) => {
  const o = { n: p.name, a: p.address || "", c: p.cat || "", l: p.list, y: p.city || "", r: p.arr || 0, w: p.website || "", i: p.instagram || "" };
  if (Number.isFinite(p.lat) && Number.isFinite(p.lng)) { o.la = Math.round(p.lat * 1e5) / 1e5; o.lo = Math.round(p.lng * 1e5) / 1e5; }
  for (const k of Object.keys(o)) if (!o[k]) delete o[k];
  return o;
};
function gfVilleBtn(c) {
  // Tel-Aviv / Jérusalem : seul le propriétaire les voit. Un ami ne recevrait rien, donc pas de bouton.
  if (GF_PAUSE.has(c.id)) return `<p class="ville-note">${esc(c.name)} est en pause pour les autres : un ami qui recevrait cette ville ne verrait rien.</p>`;
  const m = gfVilleMiennes(c.id).length;
  if (!gfVilleIds(c.id).length && !m) return "";
  return `<button class="btn wide" data-gf-ville-share>${icon("share")}Envoyer ${esc(c.name)} à un ami</button>`
    + (m ? `<p class="ville-note">${m > GF_VILLE_X ? `Tes ${GF_VILLE_X} dernières adresses ajoutées partent` : m > 1 ? `Tes ${m} adresses ajoutées partent` : "Ton adresse ajoutée part"} avec : nom, adresse, type, site et Instagram, sans tes notes.</p>` : "");
}
async function gfVilleShare() {
  const c = gfCity(), mine = gfVilleMiennes(c.id).slice(-GF_VILLE_X);
  if (GF_PAUSE.has(c.id) || (!gfVilleIds(c.id).length && !mine.length)) return;
  const base = window.GF_NATIVE && window.GATE_CFG ? window.GATE_CFG.link : location.origin + location.pathname;
  const url = `${base}?ville=${encodeURIComponent(c.id)}${mine.length ? `&x=${b64e(JSON.stringify(mine.map(gfVilleX)))}` : ""}`;
  const nb = gfVilleIds(c.id).length ? gfVilleNb(c.id) : gfCount(mine.length);
  const text = `${c.name} sur Cozy Spots : ${nb}`;
  try {
    if (navigator.share) await navigator.share({ title: `${c.name} · Cozy Spots`, text, url });
    else { await navigator.clipboard.writeText(`${text}\n${url}`); toast("Lien copié"); }
  } catch { /* partage annulé */ }
}
// Adresses reçues dans un lien : remises au propre (même filtre que les adresses publiées), villes en pause écartées.
function gfVilleRecues(raw, id) {
  if (!raw) return [];
  let L;
  try { L = JSON.parse(b64d(raw)); } catch { L = null; }
  if (!Array.isArray(L)) return Object.assign([], { illisible: true }); // lien coupé ou abîmé : on le dit
  const t = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  return L.slice(0, GF_VILLE_X).map((o, k) => o && typeof o === "object" && cleanPlace({
    id: `${uid()}${k}`, name: t(o.n, 80), address: t(o.a, 200), cat: t(o.c, 40), city: t(o.y, 60),
    list: ["paris", "precieuses", "sorties", "villes"].includes(o.l) ? o.l : "villes", arr: o.r, lat: o.la, lng: o.lo,
    website: t(o.w, 300), instagram: t(o.i, 60).replace(/[^\w.]/g, ""),
  })).filter((p) => p && (!window.Moderation || window.Moderation.propre([p.name, p.address, p.cat, p.city].join(" "))) && (id === null || gfCityOf(p) === id) && !gfPaused(p)); // id null : collection, toutes villes
}
const GF_LIEN_COUPE = "Une partie du lien n'a pas pu être lue";
// Les adresses reçues (ville ou collection) : une ligne par adresse, rien à toucher tant qu'elles ne sont pas gardées.
const gfRecuesListe = (L) => `<ul class="ville-recue">${L.map((p) => `<li><b>${esc(p.name)}</b><small>${esc([p.cat, p.arr ? `Paris ${p.arr === 1 ? "1er" : p.arr + "e"}` : p.city].filter(Boolean).join(" · "))}</small>${p.address ? `<small>${esc(p.address)}</small>` : ""}</li>`).join("")}</ul>`;
const gfRecuesBouton = (v, classe = "btn primary", texte = `Garder ${v.places.length > 1 ? `ces ${v.places.length} adresses` : "cette adresse"}`) => (v.fait ? `<p class="ville-note">✓ ${v.places.length > 1 ? "Gardées" : "Gardée"} dans Mes listes</p>` : v.places.every((p) => dejaLa(p)) ? `<button class="${classe}" disabled>✓ ${v.places.length > 1 ? "Adresses gardées" : "Adresse gardée"}</button>` : `<button class="${classe}" data-gf-ville-garder>${texte}</button>`);
// Ouverture d'un lien ?ville=… : appelé au démarrage (app.js). Renvoie true si le lien a été pris en charge.
function gfVilleFromLink(qs) {
  const id = qs.get("ville");
  if (!id) return false;
  const recues = gfVilleRecues(qs.get("x"), id);
  history.replaceState(null, "", location.pathname);
  show("accueil");
  const c = gfCities(true).find((x) => x.id === id), base = !!c && gfVilleIds(id).length > 0;
  if (recues.length) {
    // Les adresses de l'ami d'abord (une page à part), avec de quoi les garder et, s'il y en a, celles de Cozy Spots.
    gfOpen({ villeRecue: { id, nom: c ? c.name : id.startsWith("v:") ? id.slice(2, 42) : id, places: recues, base } });
  } else if (!base) toast("Cette ville n'est pas encore dans Cozy Spots");
  else gfVilleOuvrir(id);
  if (recues.illisible) toast(GF_LIEN_COUPE);
  return true;
}
function gfVilleOuvrir(id) {
  const c = gfCities(true).find((x) => x.id === id);
  if (!c) return;
  gfSetHidden(id, false);
  GF.city = id; store.set("gfCity", id); gfOpen(null); window.scrollTo({ top: 0 });
  toast(`${c.name} : ${gfVilleNb(id)}`);
}
// Page des adresses reçues : une ligne par adresse (rien à toucher tant qu'elles ne sont pas gardées).
function gfVilleRecueBody(L, head) {
  const v = L.villeRecue, n = v.places.length;
  return head(esc(v.nom), `<p class="coll-sub">Envoyé par un ami · ${gfCount(n)} de sa liste</p>
    <div class="coll-acts">${gfRecuesBouton(v)}
    ${v.id && (v.base || v.fait) ? `<button class="btn" data-gf-ville-voir>Voir ${esc(v.nom)}${v.base ? ` · ${gfVilleNb(v.id)}` : ""}</button>` : ""}</div>`)
    + gfRecuesListe(v.places);
}
// Garder les adresses reçues : elles deviennent les miennes (dans Mes listes), sauf celles que j'ai déjà.
function gfVilleGarder() {
  const v = GF.list && (GF.list.villeRecue || GF.list.sharedColl);
  if (!v || !v.places?.length || v.fait) return;
  const neuves = v.places.filter((p) => !dejaLa(p)).map((p) => ({ ...p, want: true, createdAt: Date.now() }));
  if (neuves.length) { store.set("custom", [...neuves, ...store.get("custom", [])]); rebuild(); }
  v.fait = true; gfOpen(GF.list, true);
  toast(neuves.length ? `${gfCount(neuves.length)} gardée${neuves.length > 1 ? "s" : ""} dans Mes listes` : "Tu avais déjà toutes ces adresses");
}
function gfQuickSec() {
  return `<section class="sec qsec"><div class="sec-h"><h2>Choisir vite</h2><span data-compteur="gf-total-${GF.city}">${gfCountLabel()}</span></div>${gfQuickBar()}</section>`;
}
function gfQuickBody(L, head) {
  const on = L.quick, R = gfQuickRes(on);
  const needPos = on.includes("near") && !S.me;
  const hrs = on.some((id) => GF_QUICK.find((f) => f.id === id)?.hours);
  const known = hrs ? gfQuickPool().filter(hasOh).length : 0;
  const ALL = [...GF_ENVIES, ...(GF.city === "paris" ? GF_SECTS : []), ...GF_QUICK], Z = GF.city === "paris" && GF_SECTS.find((s) => on.includes(s.id));
  const title = on.some((id) => ALL.some((f) => f.id === id)) ? ALL.filter((f) => on.includes(f.id)).map((f) => f.label).join(" · ") : "Choisir vite";
  const note = [
    on.length ? `<b>${gfCount(R.length)}</b>` : "Choisis un ou plusieurs filtres.",
    Z ? gfArrList(Z) + (Z.towns ? " et villes voisines" : "") : "",
    hrs ? `horaires connus pour ${known} adresses seulement` : "",
    on.includes("soir") ? `ouvertes ce soir entre ${ohFmt(gfSoir().de)} et 2h` : "",
  ].filter(Boolean).join(" · ");
  const list = needPos ? gfNeedPos()
    : on.length && !R.length ? `<p class="none">${on.length > 1 ? "Rien avec tous ces filtres. Retire-en un pour voir plus d'adresses." : "Aucune adresse ne correspond pour l'instant."}</p>`
    : `${R.loin ? `<p class="qnote">${GF_LOIN}</p>` : ""}${gfCartes(R, hrs ? ["Ouvert maintenant"] : [], 60, (x) => gfCard(x.p, null, x.m))}`;
  return head(esc(title), `${gfQuickBar(on, true)}<p class="qnote">${note}</p>`) + list;
}

/* ---------- Bons plans : offres des restos et bons plans, au même endroit ----------
   Les offres des restos (Espace resto) se lisent sans compte (fonction gf_public_offers, supabase/bons-plans-public.sql).
   Les bons plans des membres restent entre amis : on voit ceux de ses amis et les siens. */
const GF_OFF = { list: (() => { try { return JSON.parse(localStorage.getItem("gfl.publicOffers") || "[]"); } catch (e) { return []; } })(), at: 0 };
async function gfLoadOffers(force) {
  const acc = window.Account;
  if (!acc || !acc.sb || (!force && Date.now() - GF_OFF.at < 5 * 60000)) return;
  GF_OFF.at = Date.now();
  try {
    const { data, error } = await acc.sb.rpc("gf_public_offers");
    if (error || !Array.isArray(data)) return;
    const before = JSON.stringify(GF_OFF.list);
    GF_OFF.list = data;
    try { localStorage.setItem("gfl.publicOffers", JSON.stringify(data)); } catch (e) {}
    if (JSON.stringify(data) !== before && S.view === "accueil") renderHome();
  } catch (e) {}
}
const gfOfferPhoto = (path) => {
  if (typeof path !== "string" || !/^[0-9a-f-]{36}\/[\w.-]{6,80}\.(jpe?g|webp|png)$/i.test(path)) return "";
  try { return window.Account.sb.storage.from("gf-photos").getPublicUrl(path).data.publicUrl; } catch (e) { return ""; }
};
const gfLive = (until) => !until || String(until) >= new Date().toISOString().slice(0, 10);
const gfFrDate = (d) => { try { return new Date(d + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "long" }); } catch (e) { return d; } };
function gfDeals() {
  const byId = new Map(S.places.map((p) => [p.id, p]));
  const hidden = (kind, id) => !!(window.Moderation && window.Moderation.isHidden(kind, id));
  const out = window.Partenaires ? window.Partenaires.offres() : [];
  for (const o of GF_OFF.list) {
    const p = byId.get(o.place_id);
    if (!p || !gfLive(o.until) || hidden("offre", o.id)) continue;
    out.push({ p, kind: "resto", text: o.text, until: o.until, photo: gfOfferPhoto(o.photo), at: o.created_at || "" });
  }
  const me = window.Account && window.Account.user ? window.Account.user.id : null;
  for (const p of S.places) {
    if (p.deal && p.deal.t && gfLive(p.deal.until) && !p.fromFriend) out.push({ p, kind: "moi", text: p.deal.t, until: p.deal.until });
    for (const f of p.friends || []) {
      if (f.uid === me || !f.deal || !f.deal.t || !gfLive(f.deal.until) || hidden("bonplan", f.uid + ":" + p.id)) continue;
      out.push({ p, kind: "ami", who: window.Social && window.Social.nameOf ? window.Social.nameOf(f.uid) : "", text: f.deal.t, until: f.deal.until });
    }
  }
  return out.filter((d) => gfVisible(d.p) && !d.p.closed);
}
function gfDealCard(d) {
  const p = d.p, z = gfZone(p), where = /^\d+$/.test(z) ? `Paris ${+z === 1 ? "1er" : z + "e"}` : z;
  const badge = d.kind === "partenaire" ? "Partenaire" : d.kind === "resto" ? "Offre du resto" : d.kind === "moi" ? "Mon bon plan" : `Bon plan de ${esc(d.who || "un ami")}`;
  return `<button class="deal-card ${d.kind}" data-gf-id="${esc(p.id)}"${d.kind === "partenaire" ? ` data-offre-vue="${esc(p.id)}"` : ""}>
    ${d.photo ? `<span class="dph" style="background-image:url('${esc(d.photo)}')"></span>` : ""}
    <span class="dtx"><span class="dbadge">${badge}</span><b>${esc(p.name)}</b><small>${esc([gfCuis(p) || p.cat, where].filter(Boolean).join(" · "))}</small>
    <span class="dtext">${esc(d.text)}</span>${(d.kind === "partenaire" || d.kind === "resto") && window.gfAlcool ? window.gfAlcool(d.text) : ""}${d.until ? `<small class="duntil">Jusqu'au ${esc(gfFrDate(d.until))}</small>` : ""}</span></button>`;
}
function gfDealsSec() {
  const n = gfDeals().filter((d) => gfCityOf(d.p) === GF.city).length;
  return `<section class="sec"><button class="deals-cta" data-gf-deals><span class="ic">%</span><span><b>Bons plans</b><small>${n ? `${n} bon${n > 1 ? "s" : ""} plan${n > 1 ? "s" : ""} en ce moment` : "Offres des restos, happy hours, menus du midi"}</small></span><i>›</i></button></section>`;
}
function gfDealsBody(L, head) {
  gfLoadOffers();
  const all = gfDeals().filter((d) => gfCityOf(d.p) === GF.city);
  const zs = [...new Set(all.map((d) => gfZone(d.p)).filter(Boolean))].sort((a, b) => (/^\d+$/.test(a) && /^\d+$/.test(b) ? +a - +b : a.localeCompare(b, "fr")));
  const items = L.z ? all.filter((d) => gfZone(d.p) === L.z) : all;
  const label = (z) => (/^\d+$/.test(z) ? (+z === 1 ? "1er" : z + "e") : z);
  const bar = zs.length > 1 ? `<div class="qf" aria-label="Quartier"><button class="${!L.z ? "on" : ""}" data-gf-dz="">Partout</button>${zs.map((z) => `<button class="${L.z === z ? "on" : ""}" data-gf-dz="${esc(z)}">${esc(label(z))}</button>`).join("")}</div>` : "";
  const part = items.filter((d) => d.kind === "partenaire"), resto = items.filter((d) => d.kind === "resto"), autres = items.filter((d) => d.kind === "ami" || d.kind === "moi");
  if (part.length) window.Partenaires.guetter();
  const signedIn = !!(window.Account && window.Account.user);
  const pro = `<div class="deal-pro"><b>Tu as un resto, un bar, un café ?</b><p>Publie tes offres ici : ouvre la fiche de ton établissement et touche « C'est ton établissement ? Publie tes offres ici ». Après vérification, publier une offre ne coûte rien.${window.GF_NATIVE ? "" /* règle Apple 3.1 : pas d'achat hors de l'appli proposé dans l'appli */ : ' Le partenariat (mise en avant avec le badge « Partenaire ») est payant, au mois&nbsp;: <a href="mailto:contact@officinadisegni.fr?subject=Partenariat%20Cozy%20Spots">contact@officinadisegni.fr</a>.'}</p></div>`;
  return head("Bons plans", `${bar}<p class="qnote">${items.length ? `<b>${items.length}</b> en ce moment` : "Rien pour l'instant ici."}</p>`)
    + (part.length ? `<div class="subhead" style="--sc:var(--accent)"><h3>Offres des partenaires</h3><i></i><span>${part.length}</span></div>${window.Partenaires.mention}<div class="deal-list">${part.map(gfDealCard).join("")}</div>` : "")
    + (resto.length ? `<div class="subhead" style="--sc:var(--accent)"><h3>Offres des restos</h3><i></i><span>${resto.length}</span></div><div class="deal-list">${resto.map(gfDealCard).join("")}</div>` : "")
    + (autres.length ? `<div class="subhead" style="--sc:#2c7a4b"><h3>${autres.some((d) => d.kind === "ami") ? "Bons plans de tes amis" : "Tes bons plans"}</h3><i></i><span>${autres.length}</span></div><div class="deal-list">${autres.map(gfDealCard).join("")}</div>` : "")
    + (!signedIn ? `<p class="none">Connecte-toi pour voir aussi les bons plans de tes amis (menu du midi, happy hour, offre TheFork…).</p>${window.Account && window.Account.guest ? `<div class="row-actions" style="justify-content:center"><button class="btn" type="button" data-signin>Me connecter ou créer mon compte</button></div>` : ""}` : !autres.length ? `<p class="none">Ajoute un bon plan depuis la fiche d'une adresse : tes amis le verront ici.</p>` : "")
    + pro;
}

function gfHomeBody() {
  if (!gfPret()) return `<div style="height:34px"></div>${gfSquelette(5, "Chargement des adresses…")}`;
  // La liste n'est pas arrivée (réseau coupé à la première ouverture) : on le dit, avec de quoi recommencer.
  if (S.charge && !S.base.length && !S.places.length) return `<div style="height:34px"></div><p class="none">${navigator.onLine ? "Les adresses n'ont pas pu être chargées. Réessaie dans un moment." : PAS_CONNEXION}<br><button class="btn primary" type="button" data-gf-retry>Réessayer</button></p>`;
  const c = gfCity(), P = gfPool();
  const { Z, ks } = gfZkeys(P);
  const cats = Object.entries(P.reduce((a, p) => { const k = gfCuis(p); if (k) a[k] = (a[k] || 0) + 1; return a; }, {})).sort((a, b) => gfCord(a[0]) - gfCord(b[0]));
  const outs = Object.keys(GF_OUT).map((n) => [n, P.filter((p) => gfOutOf(p) === n).length]).filter((x) => x[1]);
  const SO_ = GF.prec ? [] : gfSorties();
  const souts = ["Activité", "Soirée", "Boire un verre", "Rooftop", "Stand-up", "Resto festif", "Salon de thé", "Café", "À tester"].map((n) => [n, SO_.filter((p) => gfOutOf(p) === n).length]).filter((x) => x[1]);
  const k = P.filter((p) => p.kasher).length, h = P.filter((p) => p.halal).length;
  const moms = GF_MOMENTS.map((n) => [n, P.filter((p) => gfMoment(p) === n).length]).filter((x) => x[1]);
  const INS = gfInst().sort((a, b) => (gfGoodPhoto(b.photo) ? 1 : 0) - (gfGoodPhoto(a.photo) ? 1 : 0));
  return `<div style="height:34px"></div>
  ${GF.prec ? "" : gfQuickSec()}
  ${GF.prec || !window.Partenaires ? "" : window.Partenaires.rangee()}
  ${/* adresses en photo dès l'ouverture (test des 3 secondes, 22/12/2026) */""}
  ${INS.length ? `<section class="sec"><div class="sec-h"><h2>Les institutions</h2><button class="all" data-gf-inst>Tout voir ›</button></div>
    <div class="rail">${INS.slice(0, 12).map((p, i) => `<button class="tile cuis" data-gf-id="${esc(p.id)}" ${gfBg(gfGoodPhoto(p.photo) ? p.photo : stockOf(p), i)}><div class="t"><h3>${esc(p.name)}</h3><p>${esc(p.cat || "")}</p></div></button>`).join("")}</div></section>` : ""}
  ${GF.prec ? "" : gfDealsSec()}
  ${gfNearSec()}
  ${!GF.prec && window.Social && window.Social.homeHtml ? window.Social.homeHtml() : ""}
  ${GF.prec && !P.length ? `<p class="none">Pas encore de Précieuses à ${esc(c.name)}</p>` : `<section class="sec"><div class="sec-h"><h2>${esc(c.zoneTitle)}</h2>${GF.city === "paris" && !GF.prec ? `<button class="all" data-gf-allz>Tout voir ›</button>` : `<span>${gfCount(P.length)}</span>`}</div>
    <div class="zrail">${ks.map((z) => `<button class="zp" data-gf-zone="${esc(z)}">${gfSign(z)}<small>${gfCount(Z[z])}</small></button>`).join("")}</div>
    ${GF.prec ? "" : gfVilleBtn(c)}</section>
  <section class="sec"><div class="sec-h"><h2>Une envie ?</h2></div>
    <div class="wish"><textarea id="gfWish" rows="2" placeholder="Ex. : italien en terrasse, pas trop cher"></textarea><button data-gf-wish>Trouver</button></div>
    <div class="ex">${["Chaleureux, réconfortant et gourmand", "Léger et frais, pas cher", "Romantique avec une belle vue", "Festif entre amis, ça bouge", "Sushi de qualité", "Sucré pour le goûter"].map((x) => `<button data-gf-ex="${esc(x)}">${esc(x)}</button>`).join("")}</div></section>`}
  ${moms.length ? `<section class="sec"><div class="sec-h"><h2>Ta liste</h2></div>
    <div class="rail">${moms.map(([n, v], i) => `<button class="tile cuis" data-gf-mom="${esc(n)}" ${gfBg(gfPhoto(P.filter((p) => gfMoment(p) === n), i), i + 1, n)}><div class="t"><h3>${esc(n)}</h3><p>${gfCount(v)}</p></div></button>`).join("")}</div></section>` : ""}
  ${cats.length ? `<section class="sec"><div class="sec-h"><h2>Par cuisine</h2><button class="all" data-gf-allcats>Tout voir ›</button></div>
    <div class="rail">${cats.slice(0, 10).map(([n, v], i) => `<button class="tile cuis" data-gf-cat="${esc(n)}" ${gfBg(gfPhoto(P.filter((p) => gfCuis(p) === n), i), i + 2, n)}><div class="t"><h3>${esc(n)}</h3><p>${gfCount(v)}</p></div></button>`).join("")}</div></section>` : ""}
  ${GF.prec && outs.length ? `<section class="sec"><div class="sec-h"><h2>Soirées, rooftops & bars chic</h2></div>
    <div class="rail">${outs.map(([n, v], i) => `<button class="tile cuis" data-gf-out="${esc(n)}" ${gfBg(gfPhoto(P.filter((p) => gfOutOf(p) === n), i + 3), i + 3, n)}><div class="t"><h3>${esc(GF_OUT[n])}</h3><p>${gfCount(v)}</p></div></button>`).join("")}</div></section>` : ""}
  ${!GF.prec && SO_.length ? `<section class="sec"><div class="sec-h"><h2>Sorties & activités</h2><span>${gfCount(SO_.length)}</span></div>
    <div class="rail">${souts.map(([n, v], i) => `<button class="tile cuis" data-gf-out="${esc(n)}" ${gfBg(gfPhoto(SO_.filter((p) => gfOutOf(p) === n), i + 5), i + 5, n)}><div class="t"><h3>${esc(GF_OUT[n])}</h3><p>${gfCount(v)}</p></div></button>`).join("")}</div></section>` : ""}
  ${k || h ? `<section class="sec"><div class="sec-h"><h2>Régimes</h2></div><div class="diet">${k ? `<button data-gf-diet="kasher"><span class="seal" style="background:#1d3b78">K</span><span><b>Kasher</b><small>${gfCount(k)}</small></span></button>` : ""}${h ? `<button data-gf-diet="halal"><span class="seal" style="background:#2c7a4b">H</span><span><b>Halal</b><small>${gfCount(h)}</small></span></button>` : ""}</div></section>` : ""}
  <div style="height:20px"></div>`;
}

function gfListBody() {
  const L = GF.list, P = L.all ? S.places : gfPool();
  const head = (t, extra = "") => `<div style="height:30px"></div><div class="list-h"><button class="back" data-gf-back aria-label="Retour">‹</button><h2>${t}</h2></div>${extra}`;
  if (L.coll || L.sharedColl) return collBody(L, head);
  if (L.villeRecue) return gfVilleRecueBody(L, head);
  if (L.quick) return gfQuickBody(L, head);
  if (L.deals) return gfDealsBody(L, head);
  if (L.allcats) {
    const cats = Object.entries(P.reduce((a, p) => { const k = gfCuis(p); if (k) a[k] = (a[k] || 0) + 1; return a; }, {})).sort((a, b) => gfCord(a[0]) - gfCord(b[0]));
    return head("Toutes les cuisines") + `<div class="grid2">${cats.map(([n, v], i) => `<button class="tile" data-gf-cat="${esc(n)}" ${gfBg(gfPhoto(P.filter((p) => gfCuis(p) === n), i), i + 2, n)}><div class="t"><h3>${esc(n)}</h3><p>${v}</p></div></button>`).join("")}</div>`;
  }
  // « Tout voir » (22/12/2026, Tullio) : tous les quartiers à la suite, au même format que la page d'un quartier
  // (grandes plaques en haut, mêmes cartes avec photo, types de cuisine en grand et contrastés).
  if (L.allz) {
    const { Z, ks } = gfZkeys(P), n = ks.reduce((a, z) => a + Z[z], 0);
    return `<div class="zbar" id="gfZone"><div class="list-h" style="margin:0 0 8px"><button class="back" data-gf-back aria-label="Retour">‹</button><h2>${GF.city === "paris" ? "Tout Paris" : "Toute la ville"}</h2><span style="margin-left:auto;color:var(--muted);font-weight:700;font-size:13px">${GF.city === "paris" ? `${n} restos, cafés et bars` : gfCount(n)}</span></div>
      <div class="zrail" id="gfZbar">${ks.map((z, i) => `<button class="zp ${i ? "" : "on"}" data-gf-jump="${i}">${gfSign(z)}</button>`).join("")}</div></div>`
      + ks.map((z, i) => `<section class="zsec" id="gfz-${i}"><div class="zsec-h"><h2>${/^\d+$/.test(z) ? `Paris ${gfArr(+z)}` : esc(z)}</h2><span class="zsec-n">${gfCount(Z[z])}</span></div>${gfGrouped(P.filter((p) => gfZone(p) === z))}</section>`).join("");
  }
  if (L.zone) {
    const { ks } = gfZkeys(P), items = P.filter((p) => gfZone(p) === L.zone);
    return `<div class="zbar${GF.grow ? " grow" : ""}" id="gfZone"><div class="list-h" style="margin:0 0 8px"><button class="back" data-gf-back aria-label="Retour">‹</button><h2>${/^\d+$/.test(L.zone) ? `Paris ${gfArr(+L.zone)}` : esc(L.zone)}</h2><span style="margin-left:auto;color:var(--muted);font-weight:700;font-size:13px">${gfCount(items.length)}</span></div>
      <div class="zrail" id="gfZbar">${ks.map((z) => `<button class="zp ${z === L.zone ? "on" : ""}" data-gf-zone="${esc(z)}">${gfSign(z)}</button>`).join("")}</div></div>${gfGrouped(items)}`;
  }
  if (L.wish != null) {
    if (GF_JOUR_RE.test(norm(L.wish)) || GF_MIDI_RE.test(norm(L.wish)) || gfRepere(norm(L.wish)) || gfRue(norm(L.wish)) || gfGrandeVille(L.wish) || gfAilleurs(norm(L.wish))) return gfSearchBody(L.wish, head);
    // Toutes les adresses de la ville (restos, Précieuses, sorties) : un bar rangé dans « Sorties » doit sortir aussi.
    const { res, labels, style, partiel, needPos, loin, pres, sansVin, sansHH, prix, pasDit, verifier, large, horsZone } = gfWish(L.wish, GF.prec ? P : gfQuickPool());
    const plus = !needPos && res.length < 3 ? large().filter((x) => !res.some((y) => y.p === x.p)) : [];
    return head("Ton envie", `<p style="margin:0 0 4px;color:var(--muted)">« ${esc(L.wish)} »</p>${labels.length ? `<div class="tags" style="margin-bottom:12px">${labels.map((l) => `<span class="tag">${esc(l)}</span>`).join("")}</div>` : ""}${partiel ? `<p class="qnote">Rien ne coche tout à la fois : voici les plus proches.</p>` : ""}${sansVin ? `<p class="qnote">${GF_SANS_VIN}</p>` : ""}${sansHH ? `<p class="qnote">${GF_SANS_HH}</p>` : ""}${prix ? `<p class="qnote">${GF_PRIX}</p>` : ""}${verifier ? gfVerifier(verifier) : ""}${style ? gfStyle(style) : ""}${horsZone ? gfStyle(horsZone) : ""}${loin ? `<p class="qnote">${GF_LOIN}</p>` : ""}`)
      + (needPos ? gfNeedPos() : res.length ? gfCartes(res, labels, 40, (x) => gfCard(x.p, x.why, pres ? distM(S.me, x.p) : null)) : GF.prec ? gfRienPrec(L.wish) : pasDit ? gfPasDit(pasDit) : `<p class="none">Rien trouvé, essaie avec d'autres mots.</p>`)
      + gfPlusLarge(plus, (x) => gfCard(x.p, x.why));
  }
  if (L.near) {
    const tout = gfNear(), N = GF.openOnly ? tout.filter((x) => hasOh(x.p)) : tout, flou = GF.openOnly ? tout.filter((x) => !hasOh(x.p) && x.m < 4000).slice(0, 40) : [], bands = [["À 5 min à pied", 450], ["À 10 min", 900], ["À 20 min", 1800], ["Un peu plus loin", 4000]];
    let from = 0;
    const out = bands.map(([t, max]) => { const g = N.filter((x) => x.m >= from && x.m < max); from = max; return g.length ? `<div class="subhead" style="--sc:var(--accent)"><h3>${t}</h3><i></i><span>${g.length}</span></div><div class="cards">${g.slice(0, 40).map((x) => gfCard(x.p, null, x.m)).join("")}</div>` : ""; }).join("");
    const far = !N.some((x) => x.m < 4000);
    return head("Autour de moi", `<div class="near-acts"><button class="btn" data-gf-near><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12h3"/><path d="M19 12h3"/><path d="M12 2v3"/><path d="M12 19v3"/><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3"/></svg> Actualiser</button><button class="btn oh-toggle ${GF.openOnly ? "on" : ""}" data-gf-open aria-pressed="${!!GF.openOnly}"><i></i>Ouvert maintenant</button></div>${GF.openOnly ? `<p class="oh-note">Ouvertes d'abord ; sans horaires connus à la suite.</p>` : ""}`)
      + (out || "") + (GF.openOnly && !N.length ? `<p class="none">Aucune adresse ouverte connue autour de toi pour l'instant.</p>` : far ? `<p class="none">Rien à moins de 4 km. Voici les plus proches :</p><div class="cards">${N.slice(0, 10).map((x) => gfCard(x.p, null, x.m)).join("")}</div>` : "")
      + (flou.length ? gfTitreVerif(flou.length) + `<div class="cards">${flou.map((x) => gfCard(x.p, null, x.m)).join("")}</div>` : "");
  }
  // « À compléter » se retrouve aussi depuis « Mes listes ».
  if (L.want) {
    const n = store.get("custom", []).filter((p) => p.list === "pending").length;
    const lien = n ? `<button class="btn" data-gf-attente style="width:100%;margin-bottom:12px">À compléter (${n}) ›</button>` : "";
    return listsBody(L, (t, extra = "") => head(t, lien + extra));
  }
  let items = [], title = "", flat = false;
  if (L.diet) { items = P.filter((p) => p[L.diet]); title = L.diet === "kasher" ? "Kasher" : "Halal"; }
  if (L.out) { items = (GF.prec ? P : gfSorties()).filter((p) => gfOutOf(p) === L.out); title = esc(GF_OUT[L.out]); flat = true; }
  if (L.cat) { items = P.filter((p) => gfCuis(p) === L.cat); title = esc(L.cat); flat = true; }
  if (L.mom) { items = P.filter((p) => gfMoment(p) === L.mom); title = esc(L.mom); }
  if (L.inst) { items = gfInst(); title = "Les institutions"; flat = true; }
  if (L.who && window.Social) return gfWhoBody(L, head);
  if (L.q != null) return gfSearchBody(L.q, head);
  const body = flat ? `<div class="cards" style="margin-top:14px">${items.map((p) => gfCard(p)).join("")}</div>` : gfGrouped(items);
  return head(title) + (items.length ? body : `<p class="none">Rien ici pour l'instant.</p>`);
}

// Mots courants qui ne désignent pas un nom d'adresse en particulier.
const GF_MOTS = /^(mais|sauf|plutot|surtout|restos|restau|restaus|restaurants|resto|restaurant|restaurent|diner|dejeuner|manger|table|paris|saint|avec|pour|dans|chez|pres|autour|cote|proximite|trop|cher|raisonnable|ouverte?s?|maintenant|reserver|enfants?|famille|anniversaire|femme|mari|copine|copain|amoureux|amoureuse|quartier|germain|germin|martin|latin|soir|midi|bonne?s?|petite?s?|cuisine|calme|tranquille|happy|hours?|tard|apres|minuit|balles?|euros?|etudiante?s?|gare|metro|station|tour|proche|pas|sans|sympa|endroit|premier|rendez|vous|truc|quelque|chose|quand|pleut|faire|emmener|parents|beaux|gosses|gamins|vraie?|parisienne?|typique|affaires|jardin|ouvert|resto|cuisine|sud|sud-ouest)$/;
// Recherche : d'abord les noms qui commencent par ce qu'on tape, puis les autres noms, puis les envies comprises
// (« un verre dans l'ouest », « café 16e »), puis le reste du texte (cuisine, rue, résumé). Toutes les listes de la ville.
// Communes d'Île-de-France qu'on peut chercher : nom, code postal, position du centre.
const GF_COMMUNES = `La Défense 92400 48.892 2.238;Bobigny 93000 48.909 2.440;Montreuil 93100 48.862 2.443;Saint-Denis 93200 48.936 2.357;Aubervilliers 93300 48.914 2.383;Pantin 93500 48.894 2.409;Saint-Ouen 93400 48.912 2.334;Bagnolet 93170 48.869 2.418;Romainville 93230 48.884 2.435;Les Lilas 93260 48.880 2.417;Noisy-le-Sec 93130 48.890 2.460;Bondy 93140 48.902 2.483;Drancy 93700 48.923 2.445;La Courneuve 93120 48.927 2.396;Aulnay-sous-Bois 93600 48.938 2.494;Le Blanc-Mesnil 93150 48.938 2.461;Sevran 93270 48.939 2.527;Stains 93240 48.954 2.385;Épinay-sur-Seine 93800 48.955 2.309;Rosny-sous-Bois 93110 48.873 2.486;Noisy-le-Grand 93160 48.848 2.553;Livry-Gargan 93190 48.919 2.536;Gagny 93220 48.884 2.535;Villepinte 93420 48.962 2.546;Vincennes 94300 48.848 2.439;Saint-Mandé 94160 48.842 2.419;Fontenay-sous-Bois 94120 48.851 2.475;Nogent-sur-Marne 94130 48.837 2.483;Créteil 94000 48.790 2.455;Ivry-sur-Seine 94200 48.813 2.385;Vitry-sur-Seine 94400 48.787 2.393;Villejuif 94800 48.792 2.364;Maisons-Alfort 94700 48.806 2.437;Alfortville 94140 48.805 2.419;Charenton-le-Pont 94220 48.822 2.413;Saint-Maur-des-Fossés 94100 48.799 2.494;Champigny-sur-Marne 94500 48.817 2.516;Le Kremlin-Bicêtre 94270 48.810 2.361;Gentilly 94250 48.813 2.344;Arcueil 94110 48.806 2.336;Cachan 94230 48.794 2.332;Choisy-le-Roi 94600 48.763 2.409;Boulogne-Billancourt 92100 48.835 2.241;Neuilly-sur-Seine 92200 48.885 2.269;Levallois-Perret 92300 48.894 2.288;Clichy 92110 48.904 2.306;Asnières-sur-Seine 92600 48.911 2.285;Courbevoie 92400 48.897 2.257;Puteaux 92800 48.884 2.239;Nanterre 92000 48.892 2.207;Colombes 92700 48.923 2.252;Gennevilliers 92230 48.933 2.294;Rueil-Malmaison 92500 48.877 2.180;Suresnes 92150 48.871 2.229;Saint-Cloud 92210 48.844 2.219;Sèvres 92310 48.824 2.211;Meudon 92190 48.813 2.235;Issy-les-Moulineaux 92130 48.824 2.273;Vanves 92170 48.821 2.290;Malakoff 92240 48.817 2.299;Montrouge 92120 48.818 2.319;Clamart 92140 48.800 2.263;Antony 92160 48.754 2.298;Versailles 78000 48.804 2.134;Saint-Germain-en-Laye 78100 48.898 2.094;Argenteuil 95100 48.947 2.247;Sarcelles 95200 48.997 2.379;Cergy 95000 49.036 2.076;Enghien-les-Bains 95880 48.969 2.308;Meaux 77100 48.960 2.888;Melun 77000 48.540 2.660;Chelles 77500 48.879 2.593;Évry 91000 48.624 2.429;Massy 91300 48.731 2.275`
  .split(";").map((l) => { const [, nom, cp, lat, lng] = l.match(/^(.*) (\d{5}) ([\d.]+) ([\d.]+)$/); return { nom, cp, lat: +lat, lng: +lng }; });
const gfPlat = (s) => norm(s).replace(/[^a-z0-9]+/g, " ").trim();
// Noms courts qu'on tape vraiment (« boulogne », « neuilly », « ivry »…).
const GF_COURTS = { defense: "92400", boulogne: "92100", neuilly: "92200", levallois: "92300", asnieres: "92600", rueil: "92500", issy: "92130", ivry: "94200", vitry: "94400", charenton: "94220", "saint maur": "94100", champigny: "94500", nogent: "94130", fontenay: "94120", aulnay: "93600", rosny: "93110", epinay: "93800", "kremlin bicetre": "94270", enghien: "95880" };
// La ville tapée (« resto à Bobigny », « 93000 », « 93 ») quand il ne reste que des mots d'envie autour, sinon null :
// « rue Saint-Denis », « porte de Montreuil » ou un nom d'adresse restent une recherche ordinaire.
const GF_VOIES = /^(rue|avenue|av|boulevard|bd|place|porte|quai|pont|gare|metro|station|passage|route|square|cours|basilique|saint|martin|germain)$/;
function gfVilleTapee(n) {
  let t = ` ${gfPlat(n).replace(/\bst\b/g, "saint")} `, c = null;
  const cp = (t.match(/ ((?:77|78|91|92|93|94|95)\d{3}) /) || [])[1];
  const dep = !cp && (t.match(/^ (77|78|91|92|93|94|95) $/) || [])[1];
  if (cp) { c = GF_COMMUNES.find((x) => x.cp === cp) || { nom: cp, cp }; t = t.replace(` ${cp} `, " "); }
  if (dep) return { nom: `le ${dep}`, dep, ...GF_COMMUNES.find((x) => x.cp.startsWith(dep)), cp: "" };
  const noms = [...GF_COMMUNES.map((x) => [gfPlat(x.nom), x]), ...Object.entries(GF_COURTS).map(([k, v]) => [k, GF_COMMUNES.find((x) => x.cp === v)])].sort((a, b) => b[0].length - a[0].length);
  const trouve = noms.find(([k]) => t.includes(` ${k} `));
  if (trouve) { c = c || trouve[1]; t = t.replace(` ${trouve[0]} `, " "); }
  if (!c) return null;
  // « pas cher », « ouvert maintenant », « à 15 euros » : des critères, pas un nom (la ville était ignorée sans le dire).
  const sansDit = GF_DIT.reduce((s, d) => s.replace(d.w, " "), t).replace(/ pas (trop )?cher(e|s|es)? /g, " ").replace(GF_SOMME, " ");
  const reste = sansDit.split(" ").filter((w) => w && !/^(a|au|aux|de|du|des|d|la|le|les|l|en|ou|pres|autour|vers|dans|sur|cote|proche|ville|banlieue|restau|restaus|resto|restos|restaurant|restaurants|manger|dejeuner|diner|midi|ouvert|ce|soir|sous|bois|calme|tranquille)$/.test(w) && !GF_CONCEPTS.some((k) => k.w.test(w))
    && (GF_VOIES.test(w) || !(GF_PHRASE.test(w) || GF_COURANTS.has(w) || GF_MOTS.test(w) || GF_ENVIES.some((e) => e.w && e.w.test(w)))));
  return reste.length ? null : { ...c, reste: t.trim(), rue: c.cp === "93200" && !cp };
}
function gfVilleRes(ville, v) {
  const tous = gfUniq(S.places.filter((p) => gfVisible(p) && p.list !== "pending" && !p.closed)), cle = gfPlat(ville.nom);
  const dedans = (p) => {
    // La Défense n'est pas une commune : seulement les adresses qui la citent.
    if (ville.nom === "La Défense") return /\bla defense\b/.test(gfPlat(p.address || ""));
    const a = gfPlat(p.address || ""), z = (p.address || "").match(/\b\d{5}\b/);
    if (ville.dep) return !!z && z[0].startsWith(ville.dep);
    return (!!ville.cp && !!z && z[0] === ville.cp) || gfPlat(p.city || "") === cle || (` ${a} `).includes(` ${ville.cp} ${cle} `) || a.endsWith(` ${cle}`) && !/(^| )(rue|avenue|boulevard|place|porte|quai|route) /.test(a.slice(-cle.length - 20));
  };
  // « resto près de Bobigny » : « resto » reste demandé, y compris parmi les plus proches.
  const table = /\b(restos?|restaus?|restaurants?|manger|(?<!petit )dejeuner|diner)\b/.test(ville.reste || "") && GF_ENVIES.find((f) => f.id === "e:manger").test;
  let sansVin = false;
  let ouv = [];
  const envie = (L) => { const w = gfWish(ville.reste || "", L); sansVin = w.sansVin; ouv = w.labels.filter((l) => gfAVerif([l])); return w.labels.length ? w.res.map((x) => x.p) : table ? L.filter(table) : L; };
  const la = envie(tous.filter(dedans));
  if (la.length) return { res: la, labels: [ville.nom, ...ouv], ville, sansVin };
  const centre = ville.lat ? ville : S.me;
  const proches = centre ? envie(tous.filter((p) => p.lat)).map((p) => [p, distM(centre, p)]).filter((x) => x[1] < 100000).sort((a, b) => a[1] - b[1]).slice(0, 10) : [];
  return { res: proches.map((x) => x[0]), dist: new Map(proches), labels: ouv, ville, aucune: true, autres: tous.some(dedans), sansVin };
}
// « ny » seul veut dire New York (« cocktail ny »), sauf si un nom d'adresse s'écrit ainsi.
function gfAlias(n) {
  n = n.replace(/\bnyc\b/g, "new york");
  const t = ` ${gfPlat(n)} `;
  return / ny /.test(t) && !S.places.some((p) => p.list !== "pending" && !p.closed && gfVisible(p) && ` ${gfPlat(p.name)} `.includes(t)) ? n.replace(/\bny\b/g, "new york") : n;
}
// Villes connues qu'on peut taper sans qu'elles aient leur page (avec les villes des données et celles en pause).
const GF_AUTRES_VILLES = ["Lyon", "Marseille", "Toulouse", "Nice", "Nantes", "Montpellier", "Strasbourg", "Bordeaux", "Lille", "Rennes", "Reims", "Toulon", "Grenoble", "Dijon", "Angers", "Nîmes", "Annecy", "Biarritz", "Cannes", "Aix-en-Provence", "Avignon", "La Rochelle", "Deauville", "Tours", "Rouen", "Metz", "Nancy", "Clermont-Ferrand", "Saint-Étienne", "Le Havre", "Brest", "Bayonne", "Perpignan", "Caen", "Orléans", "Besançon", "Amiens", "Limoges"];
const GF_VOIE = / (rue|avenue|av|boulevard|bd|place|quai|pont|porte|gare|passage|square|cours)( (de|du|des|d|la|le|l))*$/;
// Une adresse est-elle dans cette ville (champ ville, ou fin de l'adresse hors nom de rue) ?
function gfDansVille(p, k) {
  const a = ` ${gfPlat(p.address || "")} `;
  return gfPlat(p.city || "") === k || new RegExp(` \\d{5} ${k} `).test(a) || (a.endsWith(` ${k} `) && !GF_VOIE.test(a.slice(0, -k.length - 2)));
}
// Le reste d'une phrase (une fois la ville ou le repère retirés) appliqué à une liste d'adresses.
function gfReste(reste, liste) {
  if (!reste) return { res: liste, labels: [] };
  const w = gfWish(reste, liste);
  if (w.labels.length) return { ...w, large: null, res: w.res.map((x) => x.p) };
  const mots = reste.split(" ").filter((m) => m.length > 1 && !GF_MOTS.test(m) && !/^(a|au|aux|de|du|des|la|le|les|en|ou)$/.test(m));
  const L = /\b(restos?|restaus?|restaurants?|manger|(?<!petit )dejeuner|diner)\b/.test(reste) ? liste.filter(GF_ENVIES.find((f) => f.id === "e:manger").test) : liste;
  return { labels: [], res: L.filter((p) => { const d = gfPlat(`${p.name} ${p.cat} ${p.cuisine || ""} ${p.address || ""} ${p.summary || ""}`); return mots.every((m) => gfDebut(d, m)); }) };
}
// Repères de Paris : « resto près de la gare de Lyon » = à moins de 1,5 km, les plus proches d'abord.
const GF_REPERES = [
  // Métros et lieux connus (positions vérifiées sur OpenStreetMap). Ceux qui sont aussi un mot ou un nom courant (« Rome »,
  // « Commerce ») ne comptent qu'après « métro », « station » ou « place ». Les noms longs d'abord.
  ["Bibliothèque François-Mitterrand", /bibliotheque (francois )?mitterrand|(?<=metro )bibliotheque/, 48.8299, 2.3766], ["Strasbourg-Saint-Denis", /strasbourg (saint|st) denis/, 48.8693, 2.3543],
  ["Notre-Dame-de-Lorette", /notre dame de lorette/, 48.8760, 2.3380], ["jardin du Luxembourg", /(jardins? du )?luxembourg/, 48.8462, 2.3372], ["Lamarck-Caulaincourt", /lamarck( caulaincourt)?/, 48.8897, 2.3387],
  ["Porte de Versailles", /porte de versailles/, 48.8325, 2.2877], ["Galeries Lafayette", /galeries lafayette/, 48.8735, 2.3320], ["Faidherbe-Chaligny", /faidherbe( chaligny)?/, 48.8501, 2.3840],
  ["Palais des Congrès", /palais des congres/, 48.8787, 2.2830], ["Franklin Roosevelt", /franklin( d)? roosevelt/, 48.8690, 2.3090], ["Denfert-Rochereau", /denfert( rochereau)?/, 48.8339, 2.3324],
  ["Censier-Daubenton", /censier( daubenton)?/, 48.8407, 2.3517], ["bois de Vincennes", /bois de vincennes/, 48.8390, 2.4350], ["place des Vosges", /place des vosges/, 48.8555, 2.3655],
  ["La Motte-Picquet", /(la )?motte picquet( grenelle)?/, 48.8491, 2.2985], ["bois de Boulogne", /bois de boulogne/, 48.8640, 2.2520], ["Buttes-Chaumont", /(parc des )?buttes chaumont/, 48.8786, 2.3817],
  ["Place de Clichy", /place de clichy/, 48.8836, 2.3274], ["Arts et Métiers", /arts et metiers/, 48.8654, 2.3560], ["Sèvres-Babylone", /sevres babylone/, 48.8515, 2.3268], ["École Militaire", /ecole militaire/, 48.8549, 2.3063],
  ["place des Fêtes", /place des fetes/, 48.8768, 2.3931], ["Stade de France", /stade de france/, 48.9245, 2.3602], ["Reuilly-Diderot", /reuilly( diderot)?/, 48.8472, 2.3862], ["place d'Italie", /place d ?italie/, 48.8313, 2.3556],
  ["Bonne Nouvelle", /bonne nouvelle/, 48.8705, 2.3487], ["Saint-Augustin", /saint augustin/, 48.8755, 2.3210], ["Folies Bergère", /folies bergere/, 48.8743, 2.3450], ["place Dauphine", /place dauphine/, 48.8565, 2.3424],
  ["Père-Lachaise", /(cimetiere du )?pere lachaise/, 48.8629, 2.3870], ["Château Rouge", /chateau rouge/, 48.8873, 2.3495], ["Jules Joffrin", /jules joffrin/, 48.8925, 2.3444],
  ["Saint-Georges", /(?:saint|st) georges/, 48.8784, 2.3376], ["place Vendôme", /place vendome/, 48.8675, 2.3295], ["porte Maillot", /(porte )?maillot/, 48.8779, 2.2822],
  ["Saint-Michel", /(place |pont |fontaine )?(saint|st) michel/, 48.8535, 2.3440], ["Ménilmontant", /menilmontant/, 48.8666, 2.3835], ["Ledru-Rollin", /ledru rollin/, 48.8513, 2.3762],
  ["parc Monceau", /(parc )?monceau/, 48.8793, 2.3090], ["Palais-Royal", /palais royal/, 48.8635, 2.3370], ["place Monge", /(place )?monge/, 48.8427, 2.3521],
  ["La Villette", /(parc de )?la villette|porte de la villette/, 48.8900, 2.3870], ["Victor Hugo", /(?<=(?:metro|station|place) )victor hugo/, 48.8698, 2.2855], ["Stalingrad", /stalingrad/, 48.8842, 2.3658],
  ["Saint-Paul", /(saint|st) paul/, 48.8552, 2.3610], ["Parmentier", /parmentier/, 48.8653, 2.3745], ["Convention", /(?<=(?:metro|station|place) )convention/, 48.8372, 2.2964],
  ["La Fourche", /(?<=(?:metro|station|place) )la fourche/, 48.8874, 2.3257], ["Miromesnil", /miromesnil/, 48.8735, 2.3150], ["Madeleine", /(place |eglise )?(de )?la madeleine|(?<=metro )madeleine|madeleine/, 48.8700, 2.3245],
  ["Rambuteau", /rambuteau/, 48.8612, 2.3533], ["Daumesnil", /daumesnil/, 48.8394, 2.3957], ["Vaugirard", /vaugirard/, 48.8394, 2.3010], ["Tuileries", /(jardin des )?tuileries/, 48.8637, 2.3275],
  ["Pont-Neuf", /pont neuf/, 48.8573, 2.3416], ["Pyramides", /(?<=(?:metro|station|place) )pyramides/, 48.8658, 2.3345], ["La Muette", /la muette/, 48.8580, 2.2740],
  ["Gambetta", /gambetta/, 48.8650, 2.3985], ["Charonne", /charonne/, 48.8549, 2.3848], ["Voltaire", /voltaire/, 48.8577, 2.3800],
  ["Gobelins", /(les )?gobelins/, 48.8375, 2.3524], ["Mabillon", /mabillon/, 48.8528, 2.3352], ["Commerce", /(?<=(?:metro|station|place) )commerce/, 48.8447, 2.2938], ["Pyrénées", /(?<=metro )pyrenees/, 48.8738, 2.3852],
  ["Jourdain", /(?<=(?:metro|station|place) )jourdain/, 48.8752, 2.3893], ["Goncourt", /goncourt/, 48.8700, 2.3707], ["Marcadet", /marcadet/, 48.8913, 2.3497],
  ["Villiers", /villiers/, 48.8812, 2.3155], ["George V", /(?<=(?:metro|station|place) )george v/, 48.8720, 2.3007], ["Bataclan", /bataclan/, 48.8630, 2.3706],
  ["Blanche", /(?<=(?:metro|station|place) )blanche/, 48.8838, 2.3323], ["Sentier", /sentier/, 48.8674, 2.3473], ["Jussieu", /jussieu/, 48.8461, 2.3549], ["Maubert", /maubert( mutualite)?/, 48.8502, 2.3484],
  ["Pernety", /pernety/, 48.8341, 2.3184], ["Pereire", /pereire/, 48.8848, 2.2975], ["Auteuil", /(?<=(?:metro|station|place) )auteuil/, 48.8472, 2.2690],
  ["Olympia", /(?<=(?:metro|station|place) )olympia/, 48.8703, 2.3282], ["Jaurès", /jaures/, 48.8815, 2.3703], ["Alésia", /alesia/, 48.8282, 2.3270], ["Barbès", /barbes( rochechouart)?/, 48.8839, 2.3494],
  ["Anvers", /(?<=(?:metro|station|place) )anvers/, 48.8829, 2.3441], ["Ternes", /(les |place des )?ternes/, 48.8782, 2.2985], ["Wagram", /wagram/, 48.8839, 2.3044], ["Odéon", /odeon/, 48.8522, 2.3392],
  ["Cadet", /cadet/, 48.8760, 2.3440], ["Vavin", /vavin/, 48.8421, 2.3290], ["Alma", /(pont de l )?alma( marceau)?/, 48.8646, 2.3010], ["Rome", /(?<=(?:metro|station|place) )rome/, 48.8823, 2.3215],
  ["Cité", /(?<=(?:metro|station|place) )cite/, 48.8549, 2.3472],
  ["gare de Lyon", /gare de lyon/, 48.8443, 2.3744], ["gare du Nord", /gare du nord/, 48.8809, 2.3553], ["gare de l'Est", /gare de l ?est/, 48.8768, 2.3592],
  ["gare Saint-Lazare", /(gare )?(saint|st) lazare/, 48.8763, 2.3254], ["gare Montparnasse", /(gare|tour) (de )?montparnasse/, 48.8414, 2.3200],
  ["gare d'Austerlitz", /(gare d ?)?austerlitz/, 48.8422, 2.3656], ["Bercy", /(gare de )?bercy|accor arena/, 48.8390, 2.3806],
  ["tour Eiffel", /(tour )?eiffel|champ de mars/, 48.8584, 2.2945], ["Arc de Triomphe", /arc de triomphe|(place de l )?etoile charles de gaulle/, 48.8738, 2.2950],
  ["Notre-Dame", /notre dame( de paris)?/, 48.8530, 2.3499], ["Louvre", /(musee du )?louvre/, 48.8606, 2.3376], ["Sacré-Cœur", /sacre c(oe|œ)?ur/, 48.8867, 2.3431],
  ["Panthéon", /pantheon/, 48.8462, 2.3458], ["Sorbonne", /sorbonne/, 48.8487, 2.3431], ["Invalides", /invalides/, 48.8566, 2.3126], ["Opéra Garnier", /(opera )?garnier/, 48.8720, 2.3316],
  ["Beaubourg", /beaubourg|(centre )?pompidou/, 48.8607, 2.3522], ["musée d'Orsay", /(musee d )?orsay/, 48.8600, 2.3266], ["République", /(place de la )?republique/, 48.8675, 2.3638],
  ["Nation", /(place de la )?nation/, 48.8484, 2.3959], ["Concorde", /(place de la )?concorde/, 48.8656, 2.3212], ["Hôtel de Ville", /hotel de ville/, 48.8566, 2.3522],
  ["Moulin Rouge", /moulin rouge/, 48.8841, 2.3323], ["Grand Palais", /grand palais/, 48.8661, 2.3125], ["Parc des Princes", /parc des princes/, 48.8414, 2.2530],
  ["Île Saint-Louis", /(l ?)?ile (saint|st) louis/, 48.8517, 2.3566], ["Île de la Cité", /(l ?)?ile de la cite/, 48.8549, 2.3472], ["Temple", /(?<=(?:metro|station) )temple|(?<=quartier du )temple|carreau du temple/, 48.8662, 2.3615],
  ["Bon Marché", /(?<=(?:le|du) )bon marche/, 48.8511, 2.3247],
  // Après les gares et l'opéra Garnier, qui passent en premier.
  ["Opéra", /opera/, 48.8719, 2.3316], ["Châtelet", /chatelet/, 48.8586, 2.3470], ["Montparnasse", /montparnasse/, 48.8430, 2.3240],
].map(([nom, w, lat, lng]) => ({ nom, w: new RegExp(`(?<= )(${w.source})(?= )`), lat, lng }));
// Une adresse dont le nom contient toute la phrase reste une recherche par nom.
const gfEstNom = (t) => S.places.some((p) => p.list !== "pending" && !p.closed && gfVisible(p) && ` ${gfPlat(p.name)} `.includes(t));
function gfRepere(n) {
  const t = ` ${gfPlat(n)} `, r = GF_REPERES.find((x) => x.w.test(t));
  if (!r) return null;
  const m = t.match(r.w), avant = t.slice(0, m.index).trimEnd(), apres = t.slice(m.index + m[0].length);
  // « rue du Louvre », « avenue de la République » sont des adresses.
  if (/(^| )(rue|avenue|av|boulevard|bd|quai|passage|cours|faubourg|fbg)( (de|du|des|d|la|le|l|saint|st))*$/.test(avant) || gfEstNom(t)) return null;
  const reste = `${avant.replace(/( (a|au|de|d|du|la|le|l|pres|autour|cote|proche|proximite|vers|devant|derriere|quartier|metro|station|arret|place))+$/, "")} ${apres}`.trim();
  return { ...r, reste };
}
// « autour du Louvre », « autour de la gare de Lyon », « autour d'Odéon ».
const gfAutour = (nom) => `autour ${/^(Louvre|Panthéon|Sacré|Moulin|Grand Palais|Palais|Bon Marché|Bataclan|Pont|Stade|jardin|parc|Parc|bois|musée)/.test(nom) ? "du " : /^(gare|tour|place|porte|Sorbonne|Porte|Concorde|Madeleine|République|Bibliothèque|Place)/.test(nom) ? "de la " : /^(Invalides|Tuileries|Gobelins|Ternes|Galeries|Buttes|Folies)/.test(nom) ? "des " : /^Hôtel de/.test(nom) ? "de l'" : /^Île/.test(nom) ? "de l'" : /^[AEIOUYÉÈ]/.test(nom) ? "d'" : "de "}${nom}`;
function gfRepereRes(r) {
  const ici = GF.city; GF.city = "paris";
  try {
    const d = (p) => distM(r, p), autour = (GF.prec ? gfPool() : gfQuickPool()).filter((p) => p.lat && !p.closed && d(p) <= 1500);
    const w = gfReste(r.reste, autour), res = [...w.res].sort((a, b) => d(a) - d(b));
    return { ...w, needPos: false, pres: false, res, dist: new Map(res.map((p) => [p, d(p)])), labels: [...(ici === "paris" ? [] : ["À Paris"]), gfAutour(r.nom), ...w.labels] };
  } finally { GF.city = ici; }
}
// « resto pas cher rue de Vaugirard » : la rue (avenue, boulevard, place, quai) filtre sur l'adresse.
const GF_RUE_RE = /(?<![a-z])(rue|avenue|av|boulevard|bd|bld|place|quai)\.? +/;
// Ce qui ne fait plus partie du nom de la voie : « … pas cher », « … ce soir », « … 15e ».
const GF_RUE_FIN = /^(pas|peu|ce|cette|ouverte?s?|maintenant|pour|avec|sans|en|a|au|aux|et|ou|pres|autour|qui|ou|dans|sur|paris|soir|midi|demain|calme|tranquille|cher|chers|sympa|bon|bonne|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|\d+(e|er|eme)|750\d\d)$/;
const gfVoie = (s) => ` ${gfPlat(s).replace(/\b(bd|bld|boul)\b/g, "boulevard").replace(/\bav\b/g, "avenue").replace(/\bst\b/g, "saint").replace(/\bste\b/g, "sainte").replace(/\b(de|du|des|d|la|le|les|l)\b/g, " ").replace(/\s+/g, " ").trim()} `;
function gfRue(n) {
  const m = n.match(GF_RUE_RE);
  if (!m || gfEstNom(` ${gfPlat(n)} `)) return null;
  const mots = n.slice(m.index + m[0].length).split(/ +/).filter(Boolean), pris = [];
  let noms = 0;
  for (const mot of mots) {
    const x = gfPlat(mot), article = /^(de|du|des|d|la|le|les|l)$/.test(x);
    if (!article && (GF_RUE_FIN.test(x) || (noms && GF_CONCEPTS.some((c) => c.w.test(x))))) break;
    pris.push(mot); if (!article) noms++;
  }
  if (!noms) return null;
  const nom = `${m[1]} ${pris.join(" ")}`, cle = gfVoie(nom);
  const reste = `${n.slice(0, m.index).replace(/( (a|au|sur|dans|de|la|le|l|vers|pres|cote))+ *$/, " ")} ${mots.slice(pris.length).join(" ")}`.replace(/\s+/g, " ").trim();
  // En cours de frappe (« rue de vaugi »), le début du dernier mot suffit.
  const enCours = pris.length === mots.length && gfPlat(pris[pris.length - 1]).length >= 3;
  const dans = (p) => { const a = gfVoie(p.address || ""); return a.includes(cle) || (enCours && a.includes(cle.trimEnd())); };
  return { nom, reste, dans };
}
function gfRueRes(r) {
  const liste = (GF.prec ? gfPool() : gfQuickPool()).filter((p) => !p.closed), ici = liste.filter(r.dans);
  if (!ici.length) {
    // « rue Mouffetard » : la rue nomme aussi un quartier, on le montre plutôt que tout Paris.
    const quartier = [...GF_SECTS, ...GF_QUARTIERS].some((s) => s.w.test(r.nom)), q = quartier ? `${r.reste} ${r.nom}`.trim() : r.reste;
    const w = gfReste(q, liste), res = q ? w.res : [];
    return { ...w, res, rueNote: `Aucune adresse « ${r.nom} » dans Cozy Spots.${res.length ? (quartier ? " Voici le quartier." : " Voici le reste de ta recherche, ailleurs.") : ""}` };
  }
  const w = gfReste(r.reste, ici), rien = !w.res.length && !w.needPos;
  return { ...w, res: rien ? ici : w.res, labels: [r.nom, ...(rien ? [] : w.labels)], rueNote: rien ? `Rien de ce genre ${r.nom} : voici les adresses qui y sont.` : "" };
}
// Depuis une autre ville, un arrondissement ou un quartier de Paris : on cherche à Paris et on le dit.
function gfAilleurs(n) {
  if (GF.city === "paris") return false;
  const t = ` ${gfPlat(n)} `;
  const arr = / ([1-9]|1\d|20) ?(e|eme|er) (?!(avenue|av|rue|street|etage) )/.test(t);
  // « canal », « opéra », « latin » existent aussi ailleurs : seulement les noms sans équivoque.
  const quartier = /\b(marais|saint germain|st germain|montmartre|abbesses|pigalle|bastille|oberkampf|belleville|batignolles|champs elysees|quartier latin|mouffetard|chatelet|les halles|montparnasse|butte aux cailles|trocadero|canal saint martin)\b/.test(t);
  return (arr || quartier) && !gfEstNom(t);
}
function gfAilleursRes(v) {
  const ici = GF.city; GF.city = "paris";
  try {
    const r = gfSearchRes(v);
    return { ...r, res: r.res.filter((p) => gfCityOf(p) === "paris"), labels: ["À Paris", ...r.labels] };
  } finally { GF.city = ici; }
}
// « près de la gare de … » qu'on ne connaît pas : on le dit au lieu de l'ignorer en silence.
function gfLieuInconnu(n) {
  // « près de chez moi ce soir » : c'est « près de moi » puis « ce soir », pas un lieu à reconnaître.
  for (const d of GF_DIT) if (d.id === "near") n = n.replace(d.w, " ");
  const m = ` ${gfPlat(n)} `.match(/ (?:pres|a cote|proche|autour|a proximite|gare|metro) (?:(?:de|du|des|d|la|le|l) )*(.+) $/);
  if (!m || gfEstNom(` ${gfPlat(n)} `)) return "";
  const connu = (w) => GF_MOTS.test(w) || /^(de|du|des|d|la|le|l|a|au|moi|nous|chez|ici|seine|eau|bois)$/.test(w) || GF_CONCEPTS.some((c) => c.w.test(w));
  if (GF_QUARTIERS.some((s) => s.w.test(m[1])) || GF_SECTS.some((s) => s.w.test(m[1])) || m[1].split(" ").every(connu)) return "";
  return m[0].trim().replace(/^(pres|a cote|proche|autour|a proximite) ((de|du|des|d|la|le|l) )*/, "");
}
// Une ville tapée dans la recherche (« brunch new york », « bar à Lyon ») : on cherche dedans. Paris aussi quand une
// autre ville est choisie. « avenue de New York », « gare de Lyon » ou un nom d'adresse restent une recherche ordinaire.
function gfGrandeVille(v) {
  const n = gfAlias(norm(v).trim()), t = ` ${gfPlat(n)} `, masquees = gfHidden();
  const cherche = (L) => L.map((x) => ({ ...x, k: gfPlat(x.name) })).sort((a, b) => b.k.length - a.k.length).find((x) => x.k && t.includes(` ${x.k} `));
  const connues = gfCities().filter((x) => !(x.id === "paris" && GF.city === "paris") && !masquees.has(x.id));
  let ville = cherche(connues);
  const sansPage = !ville;
  if (sansPage) {
    const pages = new Set(gfCities().map((x) => x.id));
    ville = cherche([...new Set([...GF_AUTRES_VILLES, ...GF_CITIES.filter((c) => !pages.has(c.id) && c.id !== "paris").map((c) => c.name),
      ...S.places.map(gfCityOf).filter((id) => id.startsWith("v:") && !pages.has(id)).map((id) => id.slice(2))])].map((name) => ({ name })));
  }
  if (!ville) return null;
  const i = t.indexOf(` ${ville.k} `), avant = t.slice(0, i), apres = t.slice(i + ville.k.length + 2);
  if (GF_VOIE.test(avant)) return null;
  // « Paris-Brest », « Strasbourg Saint-Denis », « un verre de Bordeaux » ne désignent pas une ville.
  if ((ville.k === "brest" && / paris$/.test(avant)) || (ville.k === "paris" && /^brest /.test(apres)) || (ville.k === "strasbourg" && /^saint denis /.test(apres)) || / (vin|verre|bouteille|canele)s? de$/.test(avant)) return null;
  const noms = S.places.filter((p) => p.list !== "pending" && !p.closed && gfVisible(p) && ` ${gfPlat(p.name)} `.includes(t));
  if ((sansPage || t.trim() !== ville.k) && noms.length) return null;
  if (ville.id === "paris") {
    if (/ autour de$/.test(avant)) return null;
    // Comme si Paris était la ville choisie ; « Paris 11 » garde son arrondissement.
    const q = n.replace(/(?:\b(?:a|au|sur|dans|en|vers|de|pres) )*\bparis\b(?:[ -](\d{1,2})\b(?! ?(?:e|eme|er)\b))?/g, (m, a) => (!a ? "" : ` ${a === "1" ? "1er" : `${a}e`}`)).replace(/\s+/g, " ").trim();
    const ici = GF.city; GF.city = "paris";
    try {
      const r = q ? gfSearchRes(q) : { res: GF.prec ? gfPool() : gfQuickPool(), labels: [] };
      return { ...r, res: r.res.filter((p) => gfCityOf(p) === "paris"), labels: ["Paris", ...r.labels] };
    } finally { GF.city = ici; }
  }
  const reste = `${avant.replace(/( (a|au|en|in|sur|dans|vers|de|d|pres|autour|cote|proche))+$/, "")} ${apres}`.trim();
  const toutes = S.places.filter((p) => (sansPage ? gfVisible(p) && gfDansVille(p, ville.k) : gfCityOf(p) === ville.id) && p.list !== "pending" && !p.closed);
  // Ses propres adresses là-bas : la recherche ordinaire les trouve.
  if (sansPage && toutes.some(gfMien)) return null;
  const w = gfReste(reste, gfUniq(toutes.filter((p) => !GF.prec || gfIsPrec(p))));
  const res = w.res;
  if (!res.length) return { res, dist: new Map(), labels: [], ville: { nom: ville.name }, aucune: true, autres: toutes.length > 0, pasDit: w.pasDit };
  return { res, act: w.act, style: w.style, labels: [ville.name, ...w.labels], partiel: w.partiel, sansVin: w.sansVin, sansHH: w.sansHH, prix: w.prix, verifier: w.verifier };
}
// « brunch à Brooklyn », « rooftop manhattan » : ces quartiers de New York, d'où qu'on cherche.
const GF_NY = { brooklyn: "Brooklyn", manhattan: "Manhattan", queens: "Queens", bronx: "Bronx", "staten island": "Staten Island" };
// Ses quartiers : [nom, ce qu'on tape, latitude, longitude, rayon en mètres, 1 = seulement quand New York est choisie].
const GF_NY_QUARTIERS = [["Times Square", "times square", 40.758, -73.9855, 700], ["Midtown", "midtown", 40.7549, -73.984, 1300], ["Upper West Side", "upper west(?: side)?", 40.787, -73.9754, 1700],
  ["Upper East Side", "upper east(?: side)?", 40.7736, -73.9566, 1700], ["Lower East Side", "lower east(?: side)?", 40.715, -73.9843, 800], ["Chelsea", "chelsea", 40.7465, -74.0014, 900],
  ["SoHo", "soho", 40.7233, -74.003, 650], ["Tribeca", "tribeca", 40.7163, -74.0086, 650], ["East Village", "east village", 40.7265, -73.9815, 800], ["Greenwich Village", "(?:greenwich|west)(?: village)?", 40.734, -74.003, 800],
  ["Harlem", "harlem", 40.8116, -73.9465, 1800], ["Flatiron", "flatiron", 40.7411, -73.9897, 600], ["Gramercy", "gramercy", 40.7368, -73.9845, 600], ["Hell's Kitchen", "hell s? ?kitchen|hells kitchen", 40.7638, -73.9918, 900],
  ["Financial District", "financial district|fidi|wall street", 40.7075, -74.0113, 800], ["Williamsburg", "williamsburg", 40.7145, -73.9565, 1500], ["Bushwick", "bushwick", 40.6958, -73.9171, 1800], ["Dumbo", "dumbo", 40.7033, -73.9881, 600],
  ["Greenpoint", "greenpoint", 40.7305, -73.9515, 1000], ["Astoria", "astoria", 40.7644, -73.9235, 1800], ["Meatpacking", "meatpacking", 40.741, -74.0076, 450], ["Hudson Yards", "hudson yards", 40.754, -74.002, 600],
  ["Nolita", "nolita", 40.7225, -73.9955, 450], ["NoHo", "noho", 40.7287, -73.9926, 400], ["Koreatown", "korea ?town|k town", 40.7477, -73.9869, 450, 1], ["Chinatown", "chinatown", 40.7158, -73.997, 600, 1],
  ["Little Italy", "little italy", 40.7195, -73.9973, 450, 1], ["Union Square", "union square", 40.7359, -73.9911, 600, 1], ["Central Park", "central park", 40.7826, -73.9656, 2000, 1]]
  .map(([nom, w, lat, lng, r, ici]) => ({ nom, w: new RegExp(` (${w}) `), lat, lng, r, ici }));
function gfNyQuartierRes(n) {
  const t = ` ${gfPlat(n)} `, ny = GF.city === "ny" || / (new york|brooklyn|manhattan) /.test(t), q = !gfHidden().has("ny") && GF_NY_QUARTIERS.find((x) => (!x.ici || ny) && x.w.test(t));
  if (!q) return null;
  const m = t.match(q.w), avant = t.slice(0, m.index);
  if (GF_VOIE.test(avant) || (t.trim() !== m[1] && gfEstNom(t))) return null;
  const tous = gfUniq(S.places.filter((p) => gfCityOf(p) === "ny" && p.lat && p.list !== "pending" && !p.closed && gfVisible(p) && (!GF.prec || gfIsPrec(p))));
  const reste = `${avant.replace(/( (a|au|en|in|sur|dans|vers|de|d|du|le|near|pres|autour|cote|proche))+$/, "")} ${t.slice(m.index + m[0].length)}`.replace(/ (new york|manhattan|brooklyn) /, " ").trim();
  const ici = GF.city; GF.city = "ny";
  try {
    const w = gfReste(reste, tous), d = (p) => distM(q, p);
    // « soho house » : un nom qu'on n'a pas, pas une envie dans le quartier.
    if (reste && !w.labels.length && !/^((un|des|les|bon|bons|meilleurs?|good|best) )*(restos?|restaus?|restaurants?|adresses?|manger|diner|dejeuner|food)( new york)?$/.test(reste)) return null;
    const tri = [...w.res].sort((a, b) => d(a) - d(b)), la = tri.filter((p) => d(p) <= q.r);
    if (la.length) return { ...w, large: null, res: w.labels.length ? w.res.filter((p) => d(p) <= q.r) : la, labels: [q.nom, ...w.labels] };
    const proches = tri.slice(0, 10);
    return { ...w, large: null, res: proches, dist: new Map(proches.map((p) => [p, d(p)])), ville: { nom: q.nom }, aucune: true, autres: tous.some((p) => d(p) <= q.r) };
  } finally { GF.city = ici; }
}
function gfNyRes(n) {
  const parQuartier = gfNyQuartierRes(n); if (parQuartier) return parQuartier;
  const t = ` ${gfPlat(n)} `, k = Object.keys(GF_NY).find((x) => t.includes(` ${x} `));
  if (!k || gfHidden().has("ny")) return null;
  const i = t.indexOf(` ${k} `), avant = t.slice(0, i), seul = t.trim() === k;
  if (GF_VOIE.test(avant) || (!seul && gfEstNom(t))) return null;
  const la = S.places.filter((p) => gfCityOf(p) === "ny" && gfZone(p) === GF_NY[k] && p.list !== "pending" && !p.closed && gfVisible(p) && (!GF.prec || gfIsPrec(p)));
  if (!la.length) return null;
  const reste = `${avant.replace(/( (a|au|en|in|sur|dans|vers|de|d|du|le|pres|autour|cote|proche))+$/, "")} ${t.slice(i + k.length + 2)}`.replace(/ new york /, " ").trim();
  const w = gfReste(reste, gfUniq(la));
  if (!w.res.length) return { res: [], dist: new Map(), labels: [], ville: { nom: GF_NY[k] }, aucune: true, autres: true, pasDit: w.pasDit };
  return { ...w, large: null, labels: [GF_NY[k], ...w.labels] };
}
// Un nom d'adresse tapé presque en entier (une lettre près), d'au moins deux mots.
function gfNomExact(n) {
  const plat = (s) => gfPlat(s).trim().replace(/^(le|la|les|l) /, ""), q = plat(n);
  return q.length >= 8 && q.includes(" ") ? S.places.filter((p) => p.list !== "pending" && !p.closed && gfVisible(p) && gfPresque(plat(p.name), q)) : [];
}
// Noms avec des fautes (« le procop », « librto », « le barfleuri ») : on compare sans accents, espaces, apostrophes ni
// article de tête ; une faute permise jusqu'à 6 lettres, deux au-delà ; le début d'un nom compte aussi.
const gfSerre = (s) => { const t = gfPlat(s).trim(), u = t.replace(/^(le|la|les|l) /, ""); return (u.length > 1 ? u : t).replace(/ /g, ""); };
// Distance d'édition (lettres en trop, en moins, changées ou inversées) de q au nom entier et à son meilleur début.
function gfEcart(q, nom) {
  let avant = null, ligne = Array.from({ length: nom.length + 1 }, (_, j) => j);
  for (let i = 1; i <= q.length; i++) {
    const l = [i];
    for (let j = 1; j <= nom.length; j++) {
      let d = Math.min(ligne[j] + 1, l[j - 1] + 1, ligne[j - 1] + (q[i - 1] === nom[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && q[i - 1] === nom[j - 2] && q[i - 2] === nom[j - 1]) d = Math.min(d, avant[j - 2] + 1);
      l[j] = d;
    }
    avant = ligne; ligne = l;
  }
  return { entier: ligne[nom.length], debut: Math.min(...ligne) };
}
// Mots français de tous les jours : jamais un nom d'adresse mal tapé, jamais « n'est pas dans Cozy Spots ».
const GF_COURANTS = new Set(`cliche ramer speak steam vannes a abord accueil achat agneau ai aide ail aime aimerais air alcool aller alors amande ami amie amis amour ananas ancien animaux annee anniv apres argentique aussi autre avant avion bague baguette bain bal balade ballet banane bar bars basilic bateau beau beaucoup beignet belle besoin beurre bien bientot billard biscuit blanc bleu boire bois boisson bonbon bonjour bonsoir boum bouteille bowling brioche brocante bruit bureau cabaret cadeau cafe cafes calin camion canard caramel carotte carte cave cerise chaise chambre champignon chanter chapeau chat chaud cherche cheval chien chiens chiot choisir chose cidre cinema cirque citron clafoutis client clim climatisation clope coco coiffeur coin colis colle comme comment confit confiture connais connait copain copine corse coucou couleur courir cours court creme crepe crepes crevette cuisiner danse danser date debout dehors deja dejeuner demain depuis dernier dessous dessus deux dire disco docteur donne dore dormir douche doux dring eau ecole ecran ecrire elle encore endroit enfant enterrement entre entree envie epices est et ete etre evenement evg evjf faim faire fait famille fatigue femme fenetre ferme fete feu fiche fille filles film fin flan flechettes fleur foie foire fois fonds foot foret forme frais fraise francais froid fromage fruit fumer fumeur garcon gare gateau gens gin glace glacee golf gout grand gratin gratuit gros halloween hammam heure hier homme hopital hotel huile idee il ile ils jamais jardin je jeu jeux jouer jour journee jus juste karting lac lait lapin laverie leger lettre levre libre linge liqueur lire lit livre loin long lundi lune macaron machine magasin magret main maintenant mais maison mal mange manger mangue marche marcher mardi mari mariage matin mauvais meilleur melon menthe menu mer merci mercredi mere miam midi miel mieux minuit moche moderne moi moins mois mon monde montagne montre mort mot moule mousse moutarde mur musee musique nage nageur neige noel noir noisette nom non nourriture nouveau nuit nutella ok on oncle opera orange original originale ou oui ouvert pain panier papa papier paquet parc parce parfait parfum parler part pas passer pate pause payer paysage peche perdu pere personne petit peu peur pharmacie photo piece pied piment pique piscine pistache pizza place plage plaisir plan plat plein pleut pluie plus poche poire poisson poivre pomme pont porc port porte porto poste potiron poulet pour pourboire pourquoi poussette prendre pres presse prix prochain proche promenade propose propre prune pub quand quel quelle quelq quelque qui quiche quiz quoi raconte ramene rapide recette regarder repas reserver reste retour reve rhum rien riviere robe rose rouge rue rugby sac sage saison salade sale salle salon salut samedi sans sante sauce saumon sauna savoir semaine sent serveur serveuse serviette seul shopping si sieste simple sirop smoothie soda soeur soif soir soiree sol soldes soleil sombre sommeil sorbet sort sorte sortie sortir souper sourire sous souvent spa spectacle sport sportif sportive stage sucre suis super sur surprends surprise tabac table tante tard tarte tasse taxi tele telephone temps tennis tete the theatre thes thon ticket tickets tiramisu toilettes toit tomate tot toujours tour tourisme tous tout train tranquille travail travailler tres triste trop trouve trouver truc truffe tu un une urgence va vacances vache vais vanille veau velo vendredi venir vent verre vers vert veste vetement veut veux viande vie vieux ville vin vinaigre vite vodka voici voila voir voiture vol vouloir vous voyage vrai week whisky yaourt yoga zoo`.split(/\s+/));
// Un mot que l'appli comprend : des fiches, des mots courants, d'une envie ou d'un quartier.
const gfConnu = (m) => m.length <= 2 || /^\d/.test(m) || GF_MOTS.test(m) || GF_PHRASE.test(m) || GF_COURANTS.has(m) || gfVocab().has(m)
  || GF_CONCEPTS.some((c) => c.w.test(m)) || GF_QUARTIERS.some((s) => s.w.test(m)) || GF_SECTS.some((s) => s.w.test(m));
let GF_APPROCHE = null;
function gfApproche(n) {
  if (GF_APPROCHE && GF_APPROCHE.n === n && GF_APPROCHE.nb === S.places.length) return GF_APPROCHE.r;
  const q = gfSerre(n), mots = gfPlat(n).trim().split(" ");
  // En deux mots (« La Pérouse ») : le nom entier, collé, article compris.
  const colle = /[ '’]/.test(n.trim()) ? gfColle(n) : "";
  let r = [];
  if (q.length >= 4 && q.length <= 40 && mots.length <= 6) {
    const faute = mots.some((m) => !gfConnu(m));
    // Que des mots de tous les jours ou de la recherche (le vocabulaire des fiches ne compte pas ici).
    const courant = mots.every((m) => GF_MOTS.test(m) || GF_PHRASE.test(m) || GF_COURANTS.has(m)
      || GF_CONCEPTS.some((c) => c.w.test(m)) || GF_QUARTIERS.some((s) => s.w.test(m)) || GF_SECTS.some((s) => s.w.test(m)));
    // Une envie bien écrite (« italien marais », « bar à vin ») n'est pas un nom mal tapé.
    const envie = !faute && gfWish(n, []).labels.length > 0;
    const max = q.length <= 6 ? 1 : 2;
    for (const p of S.places) {
      if (p.list === "pending" || p.closed || !gfVisible(p)) continue;
      const k = gfSerre(p.name), court = gfSerre(p.name.replace(/\(.*?\)| [-–:|] .*$/g, ""));
      let d = 9, debut = 0;
      if (colle.length >= 6 && colle === gfColle(p.name.replace(/\(.*?\)| [-–:|] .*$/g, ""))) d = 0;
      else for (const nom of k === court ? [k] : [k, court]) {
        if (!nom) continue;
        if (nom === q) { d = 0; debut = 0; break; }
        if (envie || nom.length + max < q.length) continue;
        const e = gfEcart(q, nom);
        // Que des mots courants (« parc », « noir », « jour ») : pas de rapprochement à une ou deux lettres.
        if (courant) { if (!e.debut && d > 0) { d = 0; debut = 1; } continue; }
        if (e.entier <= max && e.entier < d + (debut ? 1 : 0)) { d = e.entier; debut = 0; }
        // Début de nom (frappe en cours) : sans faute, ou une seule à partir de 6 lettres.
        else if (e.debut <= (faute && q.length >= 6 ? 1 : 0) && e.debut < d) { d = e.debut; debut = 1; }
      }
      if (d < 9) r.push({ p, d, debut });
    }
    const rang = (x) => x.d * 2 + x.debut;
    const mieux = Math.min(...r.map((x) => x.d));
    r = r.filter((x) => x.d <= Math.max(mieux, 0) + (mieux ? 0 : 1) || x.debut).sort((a, b) => rang(a) - rang(b));
    r.faute = faute;
  }
  GF_APPROCHE = { n, nb: S.places.length, r };
  return r;
}
// « brunch dimanche » : on cherche « brunch », puis on retire les adresses qu'on sait fermées ce jour-là. Celles aux
// horaires inconnus restent, et on le dit en une ligne.
const GF_JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const GF_JOUR_RE = new RegExp(`(?<![a-z])(?:ouverte?s? )?(?:le |les |ce |un )?(${GF_JOURS.join("|")})s?(?: (?:(?:a|en|le) )?(?:midi|soir|matin|apres.midi))?(?![a-z])`);
// « ce midi », « à midi » sans jour : aujourd'hui (jamais « après-midi »).
const GF_MIDI_RE = /(?<![a-z])(?<!apres[ -])(?:(?:ouverte?s? )?(?:(?:pour )?(?:ce|le|a|au) )?)midi(?![a-z-])/;
// « midi » : ouvert entre 12h et 14h ; « soir » : entre 19h et 22h.
const GF_CRENEAUX = { midi: [720, 840], soir: [1140, 1320] };
function gfJourRes(n) {
  const m = n.match(GF_JOUR_RE) || n.match(GF_MIDI_RE);
  // Un nom qui contient le jour reste un nom ; mais « vendredi soir » tout seul est aussi un moment : ce lieu, puis les autres.
  const nomme = m ? S.places.filter((p) => norm(p.name).includes(n)) : [];
  if (!m || (nomme.length && m[0] !== n)) return null;
  const auj = ohWall(new Date(), OH_TZ[GF.city] || null).day, j = m[1] ? GF_JOURS.indexOf(m[1]) : auj;
  const moment = (m[0].match(/(?<!apres[ -])(?<![a-z])(midi|soir)$/) || [])[1], c = GF_CRENEAUX[moment];
  const reste = n.replace(m[0], " ").replace(/\s+/g, " ").trim();
  const w = reste ? gfSearchRes(reste) : { res: GF.prec ? gfPool() : gfQuickPool(), labels: [] };
  const sait = (p) => (hasOh(p) ? 1 : 0);
  const ouvre = (p) => hasOh(p) && ohSpans(p.oh[j]).some(([d, f]) => !c || (d < c[1] && f > c[0]));
  const garde = (p) => !sait(p) || ouvre(p), un = (p) => (nomme.includes(p) ? 1 : 0);
  const res = w.res.filter(garde).sort((a, b) => un(b) - un(a) || (w.act ? gfLoinAct(a) - gfLoinAct(b) : 0) || sait(b) - sait(a));
  const dit = m[1] ? `${m[1]}${moment ? ` ${moment}` : ""}` : "ce midi";
  // Un autre jour ou un moment précis : la pastille parle de ce moment-là, pas de maintenant.
  const quand = moment || j !== auj ? { txt: `Ouvert ${dit}`, ouvre } : null;
  return { ...w, res, quand, large: w.large && (() => w.large().filter(garde)), labels: [...w.labels, dit], jourNote: res.some((p) => !sait(p)) ? `Horaires du ${m[1] || "midi"} pas toujours connus.` : "" };
}
// « ce week-end » : ouvert samedi ou dimanche (dimanche seulement si on y est déjà).
const GF_WE_RE = /(?<![a-z])(?:ouverte?s? )?(?:pour )?(?:ce |le |les |un )?week[- ]?ends?(?: prochain)?(?![a-z])/;
function gfWeekendRes(n) {
  const m = n.match(GF_WE_RE);
  if (!m || S.places.some((p) => norm(p.name).includes(n))) return null;
  const reste = n.replace(m[0], " ").replace(/\s+/g, " ").trim();
  if (GF_JOUR_RE.test(reste)) return gfSearchRes(reste); // « samedi ce week-end » : le jour suffit
  const jours = !/prochain/.test(m[0]) && ohWall(new Date(), OH_TZ[GF.city] || null).day === 6 ? [6] : [5, 6];
  const w = reste ? gfSearchRes(reste) : { res: GF.prec ? gfPool() : gfQuickPool(), labels: [] };
  const sait = (p) => (hasOh(p) ? 1 : 0), ouvre = (p) => hasOh(p) && jours.some((j) => ohSpans(p.oh[j]).length), garde = (p) => !sait(p) || ouvre(p);
  const res = w.res.filter(garde);
  return { ...w, res, quand: w.quand || { txt: "Ouvert ce week-end", ouvre }, large: w.large && (() => w.large().filter(garde)), labels: [...w.labels, "ce week-end"],
    jourNote: [w.jourNote, res.some((p) => !sait(p)) ? "Horaires du week-end pas toujours connus." : ""].filter(Boolean).join(" ") };
}
// « resto ouvert à 15h » : seulement les adresses qu'on sait ouvertes à cette heure-là ; sans horaires, on le dit.
const GF_HEURE_RE = /(?<![a-z])(?:(?:qui (?:est|sont) )?ouverte?s? )?(?:a|vers) ([01]?\d|2[0-3]) ?(?:heures?|h)(?: ?([0-5]\d))?(?![a-z0-9])/;
// « jusqu'à 5h » : encore ouvert une minute avant (un lieu qui ferme à 5h pile compte).
const GF_JUSQUA_RE = /(?<![a-z])(?:(?:ouverte?s? )?(?:(?:tres )?tard )?|ouverte?s? )jusqu(?:e |[' ’]?(?:a|au) )(?:(minuit)|([01]?\d|2[0-3]) ?(?:heures?|h)(?: ?([0-5]\d))?)(?![a-z0-9])/;
// « avant 8h » : ouvert une demi-heure plus tôt ; « après 22h » : encore ouvert une demi-heure plus tard ; « dès 7h » : à 7h.
const GF_BORNE_RE = /(?<![a-z])(?:(?:qui (?:est|sont) )?ouverte?s? )?(avant|apres|a partir de|des) ([01]?\d|2[0-3]) ?(?:heures?|h)(?: ?([0-5]\d))?(?![a-z0-9])/;
// « 2h du matin », « 8h du soir », « à minuit » : écrits comme une heure ordinaire (« matin » n'est pas une envie de brunch).
const gfHeures = (n) => n.replace(/((?:a|vers|avant|apres|des|a partir de|jusqu(?:e |[' ’]?)(?:a|au)) )?(?<![\d,.])([01]?\d|2[0-3]) ?(?:heures?|h)(?: ?([0-5]\d))? (?:du |de l[' ’]?)(mat(?:in)?|soir|apres[ -]midi|aprem)(?![a-z])/g,
  (_, avant, h, min, quand) => `${avant || "a "}${/^mat/.test(quand) || +h >= 12 ? +h : +h + 12}h${min || ""}`)
  .replace(/(?<!jusqu(?:e |[' ’]?))(?<![a-z])(a|vers|avant) minuit(?![a-z])/g, "$1 0h");
function gfHeureRes(q) {
  const n = gfHeures(q), j = n.match(GF_JUSQUA_RE), b = !j && n.match(GF_BORNE_RE), h = j || b || n.match(GF_HEURE_RE);
  if (!h) return null;
  const x = j ? (j[1] ? 0 : +j[2] * 60 + +(j[3] || 0)) : b ? +b[2] * 60 + +(b[3] || 0) : +h[1] * 60 + +(h[2] || 0);
  const mot = j ? "jusqu'à" : !b ? "à" : { avant: "avant", apres: "après" }[b[1]] || "dès";
  const jour = n.match(GF_JOUR_RE), m = j ? (x + 1439) % 1440 : (x + ({ avant: 1410, "après": 30 }[mot] || 0)) % 1440;
  const reste = n.replace(h[0], " ").replace(jour ? jour[0] : "", " ").replace(/\s+/g, " ").trim();
  const w = reste ? gfSearchRes(reste) : { res: GF.prec ? gfPool() : gfQuickPool(), labels: [] };
  // Une heure avant 6h, c'est la nuit qui suit ; sauf si on est déjà dans la nuit et qu'elle n'est pas passée
  // (à 3h, « jusqu'à 5h » = cette nuit).
  const ici = ohWall(new Date(), OH_TZ[GF.city] || null);
  const auj = jour ? GF_JOURS.indexOf(jour[1]) : (ici.day + (m < 360 && !(ici.m < 360 && m >= ici.m) ? 1 : 0)) % 7;
  const ouverts = w.res.filter((p) => openState(p, { day: auj, m })?.open), inconnus = w.res.filter((p) => !hasOh(p)).length;
  const quand = `${x ? ohFmt(x) : "minuit"}${jour ? ` ${jour[1]}` : ""}`;
  // Un type de lieu demandé : les adresses sans horaires suivent, sous « Horaires à vérifier ».
  const flou = w.labels.length ? w.res.filter((p) => !hasOh(p)) : [];
  const note = ouverts.length ? (inconnus && !flou.length ? `${gfCount(inconnus)} sans horaires connus ne ${inconnus > 1 ? "sont" : "est"} pas affichée${inconnus > 1 ? "s" : ""}.` : "")
    : `Horaires pas connus pour confirmer l'ouverture ${mot} ${quand} : vérifie avant d'y aller.`;
  const pastille = { txt: `Ouvert ${mot} ${quand}`, ouvre: (p) => !!openState(p, { day: auj, m })?.open };
  return { ...w, large: null, quand: pastille, res: ouverts.length ? [...ouverts, ...flou] : w.res.filter((p) => !hasOh(p)), labels: [...w.labels, `ouvert ${mot} ${quand}`], jourNote: note };
}
// Un nom qu'on n'a pas (« Café de Flore », « Septime ») : on ne le dit que si la phrase est clairement un nom de lieu
// (« chez X », « café de X », « le X », une majuscule ailleurs qu'au premier mot) avec un mot qui n'est pas courant.
let GF_VOCAB = null;
function gfVocab() {
  if (GF_VOCAB && GF_VOCAB.n === S.places.length) return GF_VOCAB.mots;
  GF_VOCAB = { n: S.places.length, mots: new Set(S.places.flatMap((p) => gfPlat(`${p.summary || ""} ${p.cat || ""} ${p.cuisine || ""}`).split(" "))) };
  return GF_VOCAB.mots;
}
const GF_PHRASE = /^(un|une|des|de|du|d|la|le|les|l|a|au|aux|en|ou|et|the|chez|cafe|bar|je|j|on|nous|veux|voudrais|cherche|trouve|qui|que|quoi|est|sont|bon|bonne|bien|meilleur|meilleure|meilleurs|super|top|joli|jolie|beau|belle|beaux|nouveau|nouvelle|nouveaux|ambiance|ville|coin|aujourd|hui|demain|weekend|week|end|cosy|chill|branche|stylé|style|insta|instagrammable|volonte|emporter|livraison|groupe|amis|potes|seul|deux|personnes|soiree|sortie|sorties|idee|idees|adresse|adresses|lieu|lieux|spot|spots|faim|soif|envie|coup|boire|pot|filles|garcons|mecs|fromage|traiteur|afterwork|after|mimosa|cremant|champagne|chocolat|chaud|froid|artisanal|artisanale|culturel|culturelle|the|lait|jus|biere|bieres|vin|vins|pain|boulangerie|charcuterie|salade|soupe|dessert|poulet|frites|nouilles|riz|oeufs?|pancakes?|gaufres?|cookies?|sandwich|wrap|bowl|buffet|formule|menu|carte|gratuit|wifi|travailler|teletravail|reviser|lire|danser|chanter|jouer|rire|sortir|diner|souper|collation|apero|aperitif|digestif|repas|nourriture|bouffe|graille|casse|croute)$/;
// Adresses célèbres que Cozy Spots n'a pas : reconnues même sans majuscule.
const GF_CELEBRES = /^(?:le |la |les )?(septime|clamato|cafe de flore|deux magots|tour d argent|breizh cafe)$/;
function gfInconnu(v) {
  const brut = String(v).trim(), q = gfPlat(brut).trim();
  if (q.length < 4) return "";
  const mots = q.split(" ");
  if (mots.length > 5) return "";
  const nom = (s) => ` ${gfPlat(s).trim()} `, cle = ` ${q.replace(/^(le|la|les|l) /, "")} `;
  const tous = S.places.filter((p) => p.list !== "pending");
  // Un nom proche existe, ou on est en train d'en taper le début : surtout pas « pas dans Cozy Spots ».
  const serre = gfSerre(q);
  if (tous.some((p) => nom(p.name).includes(cle) || gfSerre(p.name).startsWith(serre)) || gfNomExact(q).length || gfApproche(q).length) return "";
  if (GF_CELEBRES.test(q)) return brut;
  const liste = [...gfVocab(), ...GF_COURANTS];
  // Un mot inconnu : ni compris par l'appli, ni le début ou la faute d'une lettre d'un mot connu.
  const inconnu = (m) => m.length > 2 && !gfConnu(m) && !liste.some((w) => w.length > 3 && (w.startsWith(m) || gfPresque(m, w)));
  const lieu = q.match(/(?:^| )(?:chez|cafe de) (.+)$/) || q.match(/^(?:le|la|les) (.+)$/);
  if (lieu && lieu[1].split(" ").some(inconnu)) return brut;
  // La majuscule du premier mot ne veut rien dire (début de phrase) : seulement celles d'après.
  const majuscule = brut.split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(1).some((w) => /^\p{Lu}/u.test(w) && inconnu(gfPlat(w)));
  return majuscule ? brut : "";
}
// « le 31 décembre », « demain », « le 1er janvier » (jamais le 1er arrondissement) : lus comme un jour de la semaine.
const GF_MOIS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];
const GF_DATE_RE = new RegExp(`(?<![a-z0-9])(?:(?:pour )?(?:le |du |au |ce )?(1er|[12]?\\d|3[01]) (${GF_MOIS.join("|")})(?: 20\\d\\d)?|(?:pour )?(?:le|du) (2[1-9]|3[01])(?= (?:au |a )?(?:soir|midi)|$)|(apres[ -])?demain)(?![a-z0-9])(?: au(?= (?:soir|midi)))?`);
const GF_FETES = { "1/1": 1, "1/5": 1, "8/5": 1, "14/7": 1, "15/8": 1, "1/11": 1, "11/11": 1, "24/12": 1, "25/12": 1, "31/12": 1 };
function gfDateRes(n) {
  const m = n.match(GF_DATE_RE);
  if (!m || /(?:rue|place|avenue|quai|pont|metro|station|boulevard) (?:du |de la )?$/.test(n.slice(0, m.index)) || gfEstNom(` ${gfPlat(n)} `)) return null;
  const auj = new Date(), d = new Date(auj.getFullYear(), auj.getMonth(), auj.getDate());
  if (m[2]) { const j = parseInt(m[1], 10), mois = GF_MOIS.indexOf(m[2]); if (!j) return null; d.setFullYear(auj.getFullYear(), mois, j); if (d < new Date(auj.getFullYear(), auj.getMonth(), auj.getDate())) d.setFullYear(auj.getFullYear() + 1, mois, j); if (d.getMonth() !== mois) return null; }
  else if (m[3]) { const j = +m[3]; d.setDate(1); if (j < auj.getDate()) d.setMonth(d.getMonth() + 1); while (new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() < j) d.setMonth(d.getMonth() + 1); d.setDate(j); }
  else d.setDate(d.getDate() + (m[4] ? 2 : 1));
  const jour = GF_JOURS[(d.getDay() + 6) % 7], fete = GF_FETES[`${d.getDate()}/${d.getMonth() + 1}`];
  const r = gfSearchRes(n.replace(m[0], ` ${jour}`).replace(/\s+/g, " ").trim());
  const dit = m[4] || !m[1] && !m[3] ? "" : `Le ${d.toLocaleDateString("fr-FR", { day: "numeric", month: "long" }).replace(/^1 /, "1er ")} tombe un ${jour}. `;
  return { ...r, jourNote: `${dit}${fete ? "Jour de fête : les horaires changent souvent, vérifie auprès du lieu. " : ""}${r.jourNote || ""}`.trim() };
}
// Ce que les fiches ne disent pas (« wifi », « sans fromage », « accessible en fauteuil ») : on le dit au lieu de l'ignorer.
const GF_PAS_INDIQUE = [[/wi-?fi/, "le wifi"], [/\bchiens?\b|dog.?friendly/, "l'accueil des chiens"], [/(?:accessibles? )?sans (?:marches?|escaliers?)\b|(?:accessibles? )?(?:en |aux? )?(?:fauteuils?(?: roulants?)?|handicapes?)\b|\bpmr\b|accessibles?\b/, "l'accès en fauteuil roulant"],
  [/\bparkings?\b/, "le parking"], [/\bfumeurs?\b|\bfumer\b/, "le coin fumeurs"], [/climatis\w+|\bclim\b/, "la climatisation"], [/\bpoussettes?\b/, "l'accès en poussette"],
  [/\bsans alcool\b|\bmocktails?\b/, "les boissons sans alcool", "bar"], [/(?:entree )?gratuite?s?\b|\bfree\b/, "ce qui est gratuit"],
  // Ceux-là seulement tant qu'aucune fiche n'en parle ; sans autre mot, on montre le type de lieu le plus proche.
  [/(?<![a-z])(?<!baby[- ]?)(?:(?:voir|regarder|suivre|diffus\w*|retransm\w*) )?(?:(?:le|un|les|du|des|de) )*(?:match(?:s|es)?|foot(?:ball)?|rugby|ligue des champions)(?: (?:de |du )?(?:foot(?:ball)?|rugby|psg|basket))?\b|\bsports? bar\b|(?<=\b(?:bars?|pubs?) )(?:de |a )?sports?\b|(?<=\b(?:bars?|pubs?) )sportifs?\b/, "où voir un match", "bar", 1],
  [/\bbaby[- ]?foot\b/, "le babyfoot", "bar", 1], [/\bflechettes?\b/, "les fléchettes", "bar", 1], [/\bbillards?\b/, "le billard", "bar", 1], [/\bflippers?\b/, "le flipper", "bar", 1],
  ...["blanquette(?: de veau)?", "pot[- ]au[- ]feu", "(?:boeuf )?bourguignon", "cassoulet", "confit de canard", "andouillette", "tete de veau"].map((x) => [new RegExp(`\\b${x}\\b`), "ce plat", "bistrot francais", 1])];
const GF_SANS_CONNU = /^(gluten|lactose|viande|poisson|sucre|reserv|rendez|prise|chichi|souci|probleme|prevoir|ruiner|casser|bruit|attendre|idee|faire|que$|trop|envie)/;
function gfPasIndique(n) {
  if (gfEstNom(` ${gfPlat(n)} `)) return null;
  const x = GF_PAS_INDIQUE.find(([w, , , absent]) => w.test(n) && !(absent && S.places.some((p) => w.test(gfDit(p)))));
  if (x) {
    const reste = n.replace(x[0], "\u0001").replace(/(?:\b(?:avec|qui|accept\w*|autoris\w*|ou|on|je|peut|peux|venir|pour|mon|mes|les|le|la|du|un|de|en|et|bon|pas|sans)\b ?|\b[ld][' ’])*\u0001/, " ").replace(/\u0001/g, " ").replace(/\s+/g, " ").trim();
    return { reste: reste || x[2] || "", rien: !reste && !x[2], note: `Les fiches n'indiquent pas ${x[1]} : demande au lieu.` };
  }
  const libre = gfSans(n).n, m = libre.match(/(?<![a-z])(?:sans|pas d(?:e |[' ’]))(?:de |du |des |d[' ’])?([a-z]{3,})(?![a-z])/);
  if (/(?<![a-z])(?:sans|pas de) (?:porc|cochon|charcuterie|jambon|fromages?)/.test(n)) return { reste: "", note: "Les fiches ne disent pas tout ce qu'il y a dans les plats : demande au lieu." };
  if (!m || GF_SANS_CONNU.test(m[1])) return null;
  return { reste: n.replace(m[0], " ").replace(/\s+/g, " ").trim(), note: `« ${m[0]} » n'est pas indiqué dans les fiches : demande au lieu.` };
}
function gfSearchRes(v) {
  let n = gfReveillon(gfOu(gfAnglais(gfParisArr(gfAlias(gfSms(norm(gfThe(v)).trim()))).replace(/\s+/g, " ").trim()))); if (!n) return { res: [], labels: [] };
  n = n.replace(GF_PERSONNES, " ").replace(/\s+/g, " ").trim();
  if (!n) return { res: [], labels: [] };
  // « mes envies » : ses envies (puis le reste de la phrase) ; « mon », « ma », « mes » ne changent rien.
  const envies = /\bmes (envies|coups de c(oe|œ)ur)\b/.test(n);
  n = n.replace(/\bmes (envies|coups de c(oe|œ)ur)\b|\b(mon|ma|mes)\b/g, " ").replace(/\s+/g, " ").trim();
  if (envies) {
    const mes = S.places.filter((p) => p.want && gfVisible(p) && p.list !== "pending");
    const w = n ? gfSearchRes(n) : null;
    return { res: w ? mes.filter((p) => w.res.includes(p)) : mes, quand: w?.quand, labels: ["Mes envies", ...(w ? w.labels : [])] };
  }
  if (!n) return { res: [], labels: [] };
  if (/marches? de noel/.test(n) && !S.places.some((p) => /marche de noel/.test(gfDit(p)))) return { res: [], labels: [], pasDit: "marché de Noël" };
  // Un nom entier, même avec une faute, passe avant l'heure, le jour, le repère ou la ville qu'il contient.
  // Un nom tapé exactement (« ma cantine ») passe en tête, les adresses ajoutées comprises.
  // « le marais » avec Paris choisi : le quartier d'abord, pas le restaurant de New York qui porte ce nom.
  const quartierDit = GF.city === "paris" && /^(le |au |dans le )?marais$/.test(n);
  const tape = gfPlat(v), exacts = quartierDit ? [] : S.places.filter((p) => p.list !== "pending" && !p.closed && gfVisible(p) && gfPlat(p.name) === tape);
  const proches = quartierDit ? [] : gfApproche(n), nomEntier = (exacts.length && tape.includes(" ")) || proches.some((x) => !x.debut && (x.d === 0 || proches.faute));
  if (!nomEntier) {
    const parDate = gfDateRes(n); if (parDate) return parDate;
    const pas = !gfSearchRes.note && gfPasIndique(n);
    if (pas) {
      gfSearchRes.note = 1;
      try { const r = pas.rien ? { res: [], labels: [] } : gfSearchRes(pas.reste || n); return { ...r, jourNote: [pas.note, r.jourNote].filter(Boolean).join(" ") }; } finally { gfSearchRes.note = 0; }
    }
    const aHeure = gfHeureRes(n); if (aHeure) return aHeure;
    const parWe = gfWeekendRes(n); if (parWe) return parWe;
    const parJour = gfJourRes(n); if (parJour) return parJour;
    const repere = gfRepere(n); if (repere) return gfRepereRes(repere);
    const rue = gfRue(n); if (rue) return gfRueRes(rue);
    const ny = gfNyRes(n); if (ny) return ny;
    const ville = gfVilleTapee(n); if (ville) return gfVilleRes(ville, v);
    const grande = gfGrandeVille(n); if (grande) return grande;
    if (gfAilleurs(n)) return gfAilleursRes(n);
  }
  const pool = GF.prec ? gfPool() : gfQuickPool(), score = new Map();
  const put = (p, s) => { if ((score.get(p) || 0) < s) score.set(p, s); };
  const words = n.split(/\s+/).filter((w) => w.length > 1);
  // Les noms : d'abord ceux qui commencent par ce qu'on tape, puis ceux dont un mot commence ainsi (« rooftop » →
  // « Les Piaules rooftop »), jamais un bout de mot (« apero » ne doit pas sortir « Lapérouse »).
  // Les autres villes aussi (on cherche souvent un lieu précis), mais après celles de la ville affichée.
  const here = new Set(pool), wordStart = new RegExp("(^|[^a-z0-9])" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  for (const p of S.places) {
    if (!gfVisible(p) || p.list === "pending" || p.closed) continue;
    const nm = norm(p.name), bonus = here.has(p) ? 0 : -60;
    // Précieuses : la ville choisie ; ailleurs, seulement un nom précis (pas une envie comme « rooftop »).
    if (GF.prec && gfCityOf(p) !== GF.city && !(nm.startsWith(n) && !GF_CONCEPTS.some((c) => c.w.test(n)))) continue;
    if (nm.startsWith(n)) put(p, 100 + bonus); else if (wordStart.test(nm)) put(p, 90 + bonus);
  }
  // Les noms proches (fautes) : en tête, devant les simples débuts de mots.
  const noms = new Set();
  for (const x of proches) {
    if (GF.prec && gfCityOf(x.p) !== GF.city) continue;
    const ici = here.has(x.p) ? 0 : -60, deja = score.get(x.p) || 0;
    noms.add(x.p);
    put(x.p, (x.d === 0 && !x.debut ? 110 : deja ? deja + 1 : (x.debut ? 101 : 106) - x.d * 2) + (deja ? 0 : ici));
  }
  // Un mot précis du nom (« pizza napoletana » → Peppe Pizzeria Napoletana) : ces adresses passent devant.
  const precis = words.filter((x) => x.length > 3 && !/^(envie|sans|aime|frites|vers|autour|cote|pres|proche|depart|collegues?|personnes?|groupe|mere|maman|pere|papa|peut|sorties?|ados?)$/.test(x) && !GF_MOTS.test(x) && !GF_CONCEPTS.some((c) => c.w.test(x)) && !GF_QUARTIERS.some((s) => s.w.test(x)) && !Object.keys(GF_FAUTES).some((k) => gfPresque(x, k)));
  if (precis.length) for (const p of pool) {
    const nm = ` ${norm(p.name).replace(/[^a-z0-9]+/g, " ")}`, k = precis.filter((x) => nm.includes(` ${x}`)).length;
    if (k) put(p, 70 + k);
  }
  // Ses propres adresses d'une autre ville se trouvent par le nom de la ville, même seule (sous GF_VILLE_MIN).
  for (const p of S.places) {
    const c = p.list === "villes" && gfMien(p) && gfVisible(p) && !p.closed ? gfPlat(p.city) : "";
    if (!c || !` ${gfPlat(n)} `.includes(` ${c} `)) continue;
    const reste = ` ${gfPlat(n)} `.replace(` ${c} `, " ").split(" ").filter((x) => x.length > 1 && !GF_MOTS.test(x));
    if (reste.every((x) => gfPlat(`${p.name} ${p.cat} ${p.cuisine || ""}`).includes(x))) put(p, 80);
  }
  // « terminu nord » : c'est un nom, « nord » ne doit pas en plus sortir tout le nord de Paris.
  const exact = gfNomExact(n);
  exact.forEach((p) => put(p, here.has(p) ? 100 : 40));
  // Un nom trouvé malgré la faute : on ne rajoute pas 89 cafés derrière « cafe procop ».
  const nomSur = exact.length || (nomEntier && proches.faute);
  const w = nomSur ? { res: [], labels: [] } : gfWish(n, pool);
  // « près de moi » : seulement les adresses jugées (triées par distance), et rien tant qu'on n'a pas la position.
  if (w.needPos || (w.pres && w.res.length)) score.clear();
  w.res.forEach((x, i) => put(x.p, 60 - i / 1000));
  exacts.forEach((p) => put(p, 200));
  if (!w.labels.length && !nomSur) for (const p of pool) {
    const t = norm(`${p.name} ${p.cat} ${p.cuisine || ""} ${p.address || ""} ${p.city || ""} ${p.summary || ""}`);
    if (words.length && words.every((x) => gfDebut(t, x))) put(p, 30);
  }
  // Une même adresse rangée dans deux listes (ex. Lapérouse dans Paris et dans les Précieuses) ne sort qu'une fois.
  const seen = new Set();
  if (w.strict) for (const p of score.keys()) if (!noms.has(p) && !w.strict(p) && !norm(p.name).startsWith(n)) score.delete(p);
  const res = [...score.entries()].sort((a, b) => b[1] - a[1] || gfMien(b[0]) - gfMien(a[0])).map(([p]) => p)
    .filter((p) => { const k = norm(p.name).replace(/[^a-z0-9]/g, "") + "|" + (p.arr || norm(p.address).replace(/[^a-z0-9]/g, "").slice(0, 24)) + "|" + gfCityOf(p); if (seen.has(k)) return false; seen.add(k); return true; });
  // « resto mexicain … » avec des résultats : ce n'est pas un nom qu'on n'a pas.
  const typeTrouve = w.res.length > 0 && w.labels.length > 0 && /^(un |des )?(restos?|restaurants?) /.test(n);
  const large = w.large && (() => w.large().map((x) => x.p).filter((p) => !res.includes(p)));
  return { res, large, horsZone: w.horsZone, act: w.act, style: w.style, labels: w.labels, partiel: w.partiel, needPos: w.needPos && !exacts.length, loin: w.loin, pres: w.pres, sansVin: w.sansVin, sansHH: w.sansHH, prix: w.prix, pasDit: res.length ? "" : w.pasDit, verifier: w.verifier, lieu: nomSur ? "" : gfLieuInconnu(n), inconnu: nomSur || typeTrouve || proches.length || w.pasDit || gfLieuInconnu(n) ? "" : gfInconnu(v) };
}
const gfRienPrec = (v) => `<p class="none">Rien trouvé dans les Précieuses pour « ${esc(v)} ».</p><button type="button" class="link-btn" data-gf-partout>Chercher partout</button>`;
// En attente du GPS, introuvable ou refusée : trois phrases différentes.
const gfNeedPos = () => (locating ? `<p class="none" role="status">Je te localise… Ça peut prendre une dizaine de secondes.</p>`
  : geoOff() ? `<p class="none">Tu as coupé la position pour Cozy Spots. Réactive-la dans Réglages › Ma position.</p><button class="btn" data-open-settings>Ouvrir les Réglages</button>`
  : `<p class="none">${geoRatee && !geoDenied ? "Position introuvable pour l'instant. Réessaie dehors ou près d'une fenêtre." : "Pour voir ce qui est près de toi, autorise la position."}</p><button class="btn" data-gf-quick-pos>Me localiser</button>`);
// Affiche tout de suite l'attente, puis le résultat (si on est toujours sur la même page). locateMe dit déjà ce qui ne va pas.
function gfLocaliser(refaire) {
  const l = locateMe(true), ici = gfMemePage(), suite = () => { if (ici()) refaire(); };
  l.then(suite, suite);
  if (locating && !S.me) refaire(); else if (locating) toast("Je te localise…");
}
function gfSearchBody(v, head) {
  const { res, labels, style, partiel, needPos, loin, pres, ville, aucune, autres, dist, sansVin, sansHH, prix, lieu, jourNote, inconnu, pasDit, verifier, rueNote, quand, large, horsZone } = gfSearchRes(v);
  const plus = !needPos && res.length < 3 && large ? large().filter((p) => !res.includes(p)) : [];
  const suite = gfPlusLarge(plus, (p) => gfCard(p, null, null, quand));
  const absent = inconnu ? `<p class="qnote"><b>« ${esc(inconnu)} » n'est pas (encore) dans Cozy Spots.</b>${res.length ? " Voici ce qui s'en approche." : ""}</p>` : "";
  const notes = (horsZone ? gfStyle(horsZone) : "") + (rueNote ? `<p class="qnote"><b>${esc(rueNote)}</b></p>` : "") + (lieu ? `<p class="qnote">Lieu « ${esc(lieu)} » pas compris : la recherche n'en tient pas compte.</p>` : "") + (sansHH ? `<p class="qnote">${GF_SANS_HH}</p>` : "") + (prix ? `<p class="qnote">${GF_PRIX}</p>` : "") + (verifier ? gfVerifier(verifier) : "") + (style ? gfStyle(style) : "");
  const top = head ? head(`« ${esc(v)} »`) : '<div style="height:24px"></div>';
  const note = `<p class="qnote"><b>${gfCount(res.length)}</b>${labels.length ? " · " + esc(labels.join(" · ")) : ""}${partiel ? " · rien ne coche tout à la fois, voici les plus proches" : ""}</p>`;
  if (needPos) return top + gfNeedPos();
  const dateNote = jourNote ? `<p class="qnote">${jourNote}</p>` : "";
  if (aucune) {
    const ou = ville.dep ? `dans ${esc(ville.nom)}` : `${/^\d/.test(ville.nom) ? "au" : "à"} ${esc(ville.nom)}`;
    return top + (pasDit ? gfPasDit(pasDit) : "") + `<p class="qnote"><b>${autres ? `Rien de ce genre ${ou} pour l'instant.` : `Pas encore d'adresses ${ou}.`}</b>${res.length ? " Voici les plus proches." : ""}${sansVin ? " Pas de bar à vin repéré, ce sont des bars." : ""}${ville.rue ? " Pour la rue à Paris, tape « rue Saint-Denis »." : ""}</p>` + dateNote
      + gfCartes(res, labels, 60, (p) => gfCard(p, null, S.me ? distM(S.me, p) : dist.get(p), quand));
  }
  if (!res.length && labels[0] === "Mes envies") return top + `<p class="none">${labels.length > 1 ? "Aucune de tes envies ne correspond." : "Pas encore d'envie : touche le cœur d'une fiche pour la garder."}</p>`;
  if (!res.length && GF.prec) return top + notes + gfRienPrec(v);
  if (!res.length && pasDit) return top + notes + gfPasDit(pasDit);
  if (!res.length && rueNote) return top + notes;
  if (!res.length && absent) return top + absent;
  if (!res.length && suite) return top + notes + `<p class="none">Rien trouvé avec tout à la fois.</p>` + suite;
  if (!res.length) return top + notes + dateNote + `<p class="none">Rien trouvé pour « ${esc(v)} ». Essaie un nom, un quartier (16e, ouest…) ou une envie (un verre, un café…).</p>`;
  return top + absent + note + notes + dateNote + (sansVin ? `<p class="qnote">${GF_SANS_VIN}</p>` : "") + (loin ? `<p class="qnote">${GF_LOIN}</p>` : "") + gfCartes(res, labels, 60, (p) => gfCard(p, null, pres && S.me ? distM(S.me, p) : dist ? dist.get(p) : null, quand)) + suite;
}

// « Les adresses de … » : sa liste par ville et par cuisine, comme l'accueil, et sur la carte.
function gfWhoBody(L, head) {
  const all = S.places.filter((p) => p.list !== "pending" && gfVisible(p) && window.Social.isOf(p, L.who));
  const byCity = all.reduce((a, p) => { const c = gfCityOf(p); a[c] = (a[c] || 0) + 1; return a; }, {});
  const cities = gfCities(true).filter((c) => byCity[c.id]); // ici toutes les villes, même à 1 adresse
  if (!L.wcity || !byCity[L.wcity]) L.wcity = byCity[GF.city] ? GF.city : (cities.slice().sort((a, b) => byCity[b.id] - byCity[a.id])[0] || {}).id;
  const inCity = all.filter((p) => gfCityOf(p) === L.wcity);
  const cats = Object.entries(inCity.reduce((a, p) => { const k = gfGroup(p); a[k] = (a[k] || 0) + 1; return a; }, {})).sort((a, b) => gfCord(a[0]) - gfCord(b[0]));
  if (L.wcat && !cats.some(([k]) => k === L.wcat)) L.wcat = "";
  const items = L.wcat ? inCity.filter((p) => gfGroup(p) === L.wcat) : inCity;
  const chip = (attr, v, label, n, on) => `<button class="chip ${on ? "on" : ""}" ${attr}="${esc(v)}">${esc(label)} <span class="n">${n}</span></button>`;
  const bar = (cities.length > 1 ? `<div class="chips who-filter" aria-label="Ville">${cities.map((c) => chip("data-gf-wcity", c.id, c.name, byCity[c.id], c.id === L.wcity)).join("")}</div>` : "")
    + (cats.length > 1 ? `<div class="chips who-filter" aria-label="Cuisine">${chip("data-gf-wcat", "", "Tout", inCity.length, !L.wcat)}${cats.map(([k, n]) => chip("data-gf-wcat", k, k, n, k === L.wcat)).join("")}</div>` : "")
    + (items.some((p) => p.lat) ? `<button class="btn who-map" data-gf-wmap>${typeof icon === "function" ? icon("pin") : ""}Voir sur la carte</button>` : "");
  const title = `Les adresses de ${esc(window.Social.nameOf(L.who))}`;
  if (!all.length) return head(title) + `<p class="none">Rien ici pour l'instant.</p>`;
  return head(title, bar) + (L.wcat ? `<div class="cards" style="margin-top:14px">${items.map((p) => gfCard(p)).join("")}</div>` : gfGrouped(items));
}

renderHome = function () {
  const home = $("#home");
  if (!home) return;
  setTimeout(() => gfLoadOffers(), 0);
  GF_CORD = null;
  // Deux téléphones ont masqué chacun une ville différente et il n'en reste aucune : on réaffiche Paris.
  if (S.places.length && gfHidden().size && gfCities().every((x) => gfHidden().has(x.id))) gfSetHidden("paris", false);
  const res = $("#homeResults"); if (res) res.hidden = true;
  home.hidden = false;
  home.className = "gf";
  GF_STOCK_VUS = new Set();
  home.innerHTML = gfHero() + `<div class="gf-main">${GF.list?.zone ? '<div style="height:34px"></div>' : ""}${GF.list ? gfListBody() : gfHomeBody()}</div>`;
  if (GF.list && GF.list.zone) { const on = $("#gfZbar .zp.on"); if (on) on.scrollIntoView({ inline: "center", block: "nearest" }); }
  gfBody();
};

function gfBody() {
  // Avant le premier show() (S.view est encore vide), on ne touche pas aux classes posées dans index.html :
  // sinon le bandeau du haut réapparaissait 3 s puis l'accueil remontait d'un coup (note Google du 23/12/2026).
  if (!S.shown) return;
  const on = S.view === "accueil";
  const b = document.body.classList;
  b.toggle("gf-on", on);
  b.toggle("gf-prec", on && GF.prec);
  for (const id of ["paris", "ny", "tlv", "jer"]) b.toggle(`gf-${id}`, on && GF.city === id);
  for (const a of $$(".tabs a")) {
    const t = a.dataset.tab;
    a.classList.toggle("on", on ? (t === "precieuses" ? GF.prec : t === "envies" ? !!(GF.list?.want || GF.list?.coll) : t === "accueil" && !GF.prec && !GF.list?.want && !GF.list?.coll) : t === S.view);
  }
}
// Toucher une plaque : la page glisse vers le haut, les plaques rétrécissent et restent en haut, les restos apparaissent dessous.
// Position de la barre des arrondissements dans la page, même quand elle est déjà collée en haut
// (sinon on lit 0 et la page reste trop bas : le début de la liste restait caché sous la barre).
function gfBarTop(bar) {
  const pos = bar.style.position; bar.style.position = "static";
  const top = bar.getBoundingClientRect().top + window.scrollY;
  bar.style.position = pos; return top;
}
function gfOpenZone(z) {
  const from = window.scrollY, first = !GF.list?.zone;
  GF.list = { zone: z }; GF.grow = first; renderHome(); GF.grow = false;
  const bar = $("#gfZone"); if (!bar) return;
  if (!first) { window.scrollTo({ top: gfBarTop(bar) }); return; }
  window.scrollTo({ top: Math.min(from, gfBarTop(bar)) });
  // La position se recalcule une fois la barre rétrécie.
  requestAnimationFrame(() => requestAnimationFrame(() => { bar.classList.remove("grow"); window.scrollTo({ top: gfBarTop(bar), behavior: "smooth" }); }));
}
function gfOpen(l, keep) {
  GF.list = l; renderHome();
  if (!keep) window.scrollTo({ top: l && !l.zone ? 300 : 0 });
  // Une collection s'ouvre sur son titre, comme « Mes listes » (pas sous la photo et la recherche).
  if (l && l.coll && !keep) $("#home .list-h")?.scrollIntoView({ block: "start" });
}

// Les onglets Précieuses et Mes listes s'affichent dans l'accueil.
function gfRoute(view) {
  if (view === "precieuses") { GF.prec = true; GF.list = null; return true; }
  if (view === "envies") { GF.prec = false; GF.list = { want: 1 }; return true; }
  // Les anciens écrans Paris et Villes mènent aussi à l'accueil (une ville à la fois).
  if (view === "accueil" || view === "paris" || view === "villes" || !view) { GF.prec = false; GF.list = null; return true; }
  return false;
}

document.addEventListener("click", (e) => {
  const t = e.target;
  if (!t.closest || !t.closest("#home")) return;
  let b;
  if ((b = t.closest("[data-gf-id]"))) { openSheet(b.dataset.gfId); return; }
  if (t.closest("[data-gf-attente]")) { voirAttente(); return; }
  if ((b = t.closest("[data-gf-city]"))) { GF.city = b.dataset.gfCity; store.set("gfCity", GF.city); gfOpen(null); return; }
  if (t.closest("[data-gf-cities]")) { gfCitiesPanel(); return; }
  if (t.closest("[data-gf-ville-share]")) { gfVilleShare(); return; }
  if (t.closest("[data-gf-ville-garder]")) { gfVilleGarder(); return; }
  if (t.closest("[data-gf-ville-voir]") && GF.list?.villeRecue) { gfVilleOuvrir(GF.list.villeRecue.id); return; }
  if (t.closest("[data-gf-dark]")) { const th = gfDark() ? "light" : "dark"; store.set("theme", th); applyTheme(th); renderHome(); return; }
  if ((b = t.closest("[data-gf-zone]"))) { gfOpenZone(b.dataset.gfZone); return; }
  if (t.closest("[data-gf-allz]")) { gfOpen({ allz: 1 }, true); gfZspy = 0; gfJump(0, false); requestAnimationFrame(() => requestAnimationFrame(() => gfJump(0, false))); return; }
  if ((b = t.closest("[data-gf-jump]"))) { gfJump(+b.dataset.gfJump, true); return; }
  if ((b = t.closest("[data-gf-cat]"))) { gfOpen({ cat: b.dataset.gfCat }); return; }
  if ((b = t.closest("[data-gf-mom]"))) { gfOpen({ mom: b.dataset.gfMom }); return; }
  if ((b = t.closest("[data-gf-out]"))) { gfOpen({ out: b.dataset.gfOut }); return; }
  if ((b = t.closest("[data-gf-diet]"))) { gfOpen({ diet: b.dataset.gfDiet }); return; }
  if ((b = t.closest("[data-gf-wcity]")) && GF.list?.who) { gfOpen({ ...GF.list, wcity: b.dataset.gfWcity, wcat: "" }, true); return; }
  if ((b = t.closest("[data-gf-wcat]")) && GF.list?.who) { gfOpen({ ...GF.list, wcat: b.dataset.gfWcat }, true); return; }
  if (t.closest("[data-gf-wmap]") && GF.list?.who && window.Social) { window.Social.showOnMap(GF.list.who, GF.list.wcity, GF.list.wcat); return; }
  if ((b = t.closest("[data-gf-quick]"))) {
    const id = b.dataset.gfQuick, cur = GF.list?.quick || [];
    if (b.classList.contains("vide")) { toast("Aucune adresse avec ce filtre en plus"); return; }
    const on = gfNextQuick(cur, id);
    window.mesure && mesure("filtre_rapide", { filtre: id });
    const go = () => gfOpen({ quick: on }, !!GF.list?.quick);
    // « Près de moi » : on demande la position seulement à ce moment-là.
    if (id === "near" && on.includes("near") && !(S.me && Date.now() - S.me.t < 2 * 60000)) { go(); gfLocaliser(() => gfOpen(GF.list, true)); return; }
    go(); return;
  }
  if (t.closest("[data-gf-deals]")) { window.mesure && mesure("bons_plans_ouverts"); gfLoadOffers(true); gfOpen({ deals: 1 }); return; }
  if ((b = t.closest("[data-gf-dz]")) && GF.list?.deals) { gfOpen({ deals: 1, z: b.dataset.gfDz }, true); return; }
  if (t.closest("[data-gf-quick-pos]")) { gfLocaliser(() => gfOpen(GF.list, true)); return; }
  if (t.closest("[data-gf-near]")) { gfOpenNear(); return; }
  if (t.closest("[data-gf-open]")) { GF.openOnly = !GF.openOnly; gfOpen(GF.list, true); return; }
  if (t.closest("[data-gf-inst]")) { gfOpen({ inst: 1 }); return; }
  if (t.closest("[data-gf-allcats]")) { gfOpen({ allcats: 1 }); return; }
  if (t.closest("[data-gf-partout]")) {
    // Des Précieuses à toute l'appli, avec la même recherche.
    const l = GF.list;
    history.replaceState(null, "", "#accueil"); show("accueil"); gfBefore = null; gfOpen(l, true);
    const q = $("#gfQ"); if (q) window.scrollTo({ top: Math.max(0, q.getBoundingClientRect().top + window.scrollY - 70) });
    return;
  }
  if (t.closest("[data-gf-wish]")) { const v = $("#gfWish").value.trim(); if (v) gfOpen({ wish: v }); return; }
  if ((b = t.closest("[data-gf-ex]"))) { gfOpen({ wish: b.dataset.gfEx }); return; }
  if (t.closest("[data-gf-back]")) {
    if (GF.list?.coll) { gfOpen({ want: 1, tab: "colls" }); return; }
    const w = GF.list?.want, z = GF.list?.zone; GF.list = null; gfBefore = null; if (w) location.hash = "accueil"; renderHome();
    // Retour d'un arrondissement : on revient en douceur sur les plaques.
    const rail = z && $(".gf .zrail"); window.scrollTo({ top: rail ? Math.max(0, rail.getBoundingClientRect().top + window.scrollY - 120) : 0, behavior: z ? "smooth" : "auto" });
  }
});
// Barre de recherche : les adresses s'affichent pendant qu'on tape (22/12/2026, Tullio : devoir valider pour voir
// quelque chose, avec Choisir vite et les institutions au-dessus, ne donnait pas l'impression que ça cherchait).
// Entrée ferme simplement le clavier. Quand on efface tout, l'écran d'avant revient.
let gfLiveT = 0, gfBefore = null;
function gfLiveSearch(v) {
  const main = $("#home .gf-main"); if (!main) return;
  const was = GF.list && GF.list.q != null;
  if (!v.trim()) { if (was) { GF.list = gfBefore; gfBefore = null; } }
  else {
    if (!was) { gfBefore = GF.list; const q = $("#gfQ"); if (q) window.scrollTo({ top: Math.max(0, q.getBoundingClientRect().top + window.scrollY - 70) }); }
    GF.list = { q: v };
  }
  // On ne redessine que la partie sous la barre : le clavier reste ouvert.
  const kick = $("#home .brand small"); if (kick && !GF.prec) kick.textContent = gfKick(gfCity());
  GF_STOCK_VUS = new Set();
  main.innerHTML = `${GF.list?.zone ? '<div style="height:34px"></div>' : ""}${GF.list ? gfListBody() : gfHomeBody()}`;
}
document.addEventListener("input", (e) => {
  if (e.target.id !== "gfQ") return;
  clearTimeout(gfLiveT); const v = e.target.value;
  gfLiveT = setTimeout(() => gfLiveSearch(v), 120);
});
document.addEventListener("keydown", (e) => {
  if (e.target.id !== "gfQ" || e.key !== "Enter") return;
  const v = e.target.value.trim(); e.target.blur(); clearTimeout(gfLiveT);
  if (v) {
    window.mesure && mesure("recherche", { mots: v.split(/\s+/).length }); gfLiveSearch(v);
    // « près de moi » validé sans position : on la demande, comme la puce.
    if (gfSearchRes(v).needPos) {
      const refaire = () => { if ($("#gfQ")?.value.trim() === v) gfLiveSearch(v); };
      locateMe(true).then(refaire, refaire); refaire();
    }
  }
});

// Glisser à gauche ou à droite dans un arrondissement : arrondissement suivant ou précédent.
let gfTx = null, gfTy = 0;
document.addEventListener("touchstart", (e) => {
  if (!GF.list?.zone || S.view !== "accueil" || e.target.closest(".zrail,.rail,.sheet")) { gfTx = null; return; }
  gfTx = e.touches[0].clientX; gfTy = e.touches[0].clientY;
}, { passive: true });
document.addEventListener("touchend", (e) => {
  if (gfTx == null || !GF.list?.zone) return;
  const dx = e.changedTouches[0].clientX - gfTx, dy = e.changedTouches[0].clientY - gfTy; gfTx = null;
  if (Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.6) return;
  const { ks } = gfZkeys(gfPool()); const z = ks[ks.indexOf(GF.list.zone) + (dx < 0 ? 1 : -1)];
  if (z) gfOpenZone(z);
}, { passive: true });

// Panneau « Mes villes » (hors de l'accueil) : afficher ou masquer une ville.
document.addEventListener("click", (e) => {
  const b = e.target.closest && e.target.closest("[data-gf-hide]");
  if (!b) return;
  const id = b.dataset.gfHide, hide = b.getAttribute("aria-pressed") === "true";
  if (!gfSetHidden(id, hide)) return;
  b.setAttribute("aria-pressed", String(!hide)); b.textContent = hide ? "Masquée" : "Affichée";
  if (hide && GF.city === id) { GF.city = gfShown()[0].id; store.set("gfCity", GF.city); GF.list = null; }
  renderHome();
});

// Centre une plaque dans sa rangée sans toucher au défilement de la page
// (scrollIntoView faisait aussi bouger la page sur iPhone : la barre ne restait pas en haut).
function gfRailCenter(btn, smooth) {
  const rail = btn && btn.parentElement; if (!rail) return;
  rail.scrollTo({ left: Math.max(0, btn.offsetLeft - (rail.clientWidth - btn.offsetWidth) / 2), behavior: smooth ? "smooth" : "auto" });
}
function gfJump(i, smooth) {
  const sec = $(`#gfz-${i}`), bar = $("#gfZone");
  if (!sec || !bar) return;
  // Le titre du quartier arrive juste sous la barre collée en haut (quartier 0 : la barre est tout en haut de l'écran).
  const top = sec.getBoundingClientRect().top + window.scrollY - bar.offsetHeight + (i ? 16 : 0);
  window.scrollTo({ top: Math.max(0, top), behavior: smooth ? "smooth" : "auto" });
}
// « Tout voir » : en défilant, le quartier affiché s'allume dans la rangée de plaques du haut.
let gfZspy = -1;
window.addEventListener("scroll", () => {
  if (!GF.list || !GF.list.allz) return;
  const bar = $("#gfZone"), secs = document.querySelectorAll("#home .zsec");
  if (!bar || !secs.length) return;
  const lim = bar.getBoundingClientRect().bottom + 8;
  let on = 0;
  secs.forEach((s, i) => { if (s.getBoundingClientRect().top <= lim) on = i; });
  if (on === gfZspy) return;
  gfZspy = on;
  bar.querySelectorAll("[data-gf-jump]").forEach((b, i) => {
    b.classList.toggle("on", i === on);
    if (i === on) gfRailCenter(b, true);
  });
}, { passive: true });
