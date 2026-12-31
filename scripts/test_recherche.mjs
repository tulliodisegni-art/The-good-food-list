// Batterie de test de la recherche Cozy Spots (accueil, home.js).
// Lancement, depuis la racine du dépôt :   node scripts/test_recherche.mjs
// Il faut « playwright » (avec son Chromium) et « http-server », installés dans le projet ou en global.
// Le script construit www/ dans un dossier temporaire (hors du dépôt), le sert sur le port 8116 (PORT=… pour
// changer), simule Capacitor, fige l'heure au samedi 26/12/2026 à 20 h (Paris) et bloque tout le réseau extérieur.
// VERBEUX=1 affiche les trois premiers résultats de chaque phrase. Code de sortie 1 s'il y a un échec.
import { spawn, execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const charger = (nom) => { try { return require(nom); } catch { return require(join(execFileSync("npm", ["root", "-g"]).toString().trim(), nom)); } };
const { chromium } = charger("playwright");

const racine = fileURLToPath(new URL("..", import.meta.url)), tmp = mkdtempSync(join(tmpdir(), "cozy-rech-"));
for (const f of readdirSync(racine)) if (!["node_modules", ".git", "android", "ios", "www", "supabase", "stores", "proto", "assets"].includes(f)) cpSync(join(racine, f), join(tmp, f), { recursive: true });
execFileSync("node", [join(tmp, "scripts/build_www.mjs")], { stdio: "ignore" });
const PORT = process.env.PORT || 8116;
const serveur = spawn("http-server", [join(tmp, "www"), "-p", String(PORT), "-a", "127.0.0.1", "-c-1", "-s"], { stdio: "ignore" });
const fin = () => { serveur.kill(); rmSync(tmp, { recursive: true, force: true }); };

// Attentes : min / max (nombre de résultats), top (les 3 premiers : cat, cuisine, nom ou résumé), tous (tous les
// résultats), premier (le premier), villeTete (ville des 3 premiers), prix (prix maximal de tous les résultats), arr, ville (de tous), label (étiquettes affichées),
// prixMin, aucun / aucunCat (aucun résultat ne doit correspondre), tousCat, parmi ([regex, N] parmi les N premiers), sansLabel, sansTexte, ouvertA
// (minute de la journée), texte (page affichée), autour ([lat, lng, mètres] pour tous les résultats), tard (tous ferment à minuit ou après).
const P = "paris", NY = "ny";
const CLUBS = [/^l.arc/i, /^boum boum/i, /raspoutine/i, /^medell/i, /^deflower/i, /^le gate|^le gâte/i, /^le mirage/i];
const GARE_LYON = [48.8443, 2.3744, 1500], BOBIGNY = [48.909, 2.44, 8000];
const CAS = [
  [P, "La Pérouse", { min: 1, premier: /lap[ée]rouse/i }],
  [P, "grec pas cher", { min: 1, max: 6, tous: /grec|greek/, prix: 2 }],
  [P, "resto grec", { min: 2, max: 10, tous: /grec|greek/ }],
  [P, "grec", { min: 2, max: 12, top: /grec|greek/ }],
  [P, "kebab", { min: 1, max: 8, top: /kebab/ }],
  [P, "kebab ouvert", { max: 5, tous: /kebab/ }],
  [P, "kebab pas cher", { min: 1, max: 5, tous: /kebab/, prix: 2 }],
  [P, "poke pas cher", { max: 0, texte: /Rien trouvé/ }],
  [P, "poke", { max: 0 }],
  [P, "crepe pas cher", { min: 1, max: 4, tous: /crepe/, prix: 2 }],
  [P, "crêperie", { min: 2, max: 5, tous: /crepe/ }],
  [P, "chicha", { max: 0, texte: /Rien trouvé/ }],
  [P, "bar à chicha", { max: 0 }],
  [P, "chic", { min: 20, top: /./ }],
  [P, "happy hour", { min: 5, top: /bar|verre|rooftop|cocktail|tapas/, texte: /happy hours ne sont pas encore indiqués/i }],
  [P, "happy hour pas cher", { min: 1, prix: 2, top: /bar|verre|rooftop|cocktail|tapas/ }],
  [P, "resto ouvert tard", { min: 5, max: 450, tard: true }],
  [P, "bar ouvert après minuit", { min: 3, tard: true }],
  [P, "manger tard", { min: 5, max: 450, tard: true }],
  [P, "pizza a 10 balles", { min: 1, tous: /pizz/, texte: /à ce prix/ }],
  [P, "pizza pas cher", { min: 3, tous: /pizz/, prix: 2 }],
  [P, "resto a 10 €", { min: 5, prix: 1 }],
  [P, "burger à 10 euros", { min: 1, tous: /burger/, prix: 1 }],
  [P, "bar pas cher étudiant", { min: 3, prix: 2, top: /bar|verre|rooftop|cocktail|tapas/ }],
  [P, "resto étudiant", { min: 5, prix: 2 }],
  [P, "tacos", { min: 3, max: 25, top: /tacos|mexicain/ }],
  [P, "tacos pas cher", { min: 2, max: 20, tous: /tacos|mexicain/, prix: 2 }],
  [P, "ramen pas cher", { min: 3, max: 40, tous: /ramen/, prix: 2 }],
  [P, "couscous pas cher", { min: 2, max: 15, tous: /couscous/, prix: 2 }],
  [P, "bar paris 11", { min: 3, max: 40, arr: 11 }],
  [P, "restaurant paris 16", { min: 10, max: 90, arr: 16 }],
  [P, "paris 11", { min: 30, arr: 11 }],
  [P, "resto près de la gare de Lyon", { min: 3, max: 150, autour: GARE_LYON }],
  [P, "resto gare de lyon", { min: 3, max: 150, autour: GARE_LYON }],
  [P, "gare de Lyon", { min: 1, autour: GARE_LYON }],
  [P, "bar près de la tour eiffel", { min: 1, autour: [48.8584, 2.2945, 1500] }],
  [P, "resto près de la gare de Trifouilly", { texte: /pas (compris|reconnu)/i }],
  [P, "verre ouest", { min: 5, top: /bar|verre|rooftop|cocktail|tapas|francais/ }],
  [P, "café 16e", { min: 3, arr: 16, premier: /cafe|the|patisserie|brunch/ }],
  [P, "bar à vin calme 11e", { min: 1, arr: 11 }],
  [P, "Terminus Nord", { min: 1, max: 3, premier: /terminus/ }],
  [P, "terminu nord", { min: 1, max: 3, premier: /terminus/ }],
  [P, "brunch dimanche", { min: 5, top: /brunch|cafe/ }],
  [P, "rooftop", { min: 10, top: /rooftop|terrasse|vue|toit/ }],
  [P, "sushi", { min: 5, top: /japonais|sushi/ }],
  [P, "pizza 11e", { min: 2, arr: 11, top: /pizz|italien/ }],
  [P, "végétarien marais", { min: 1, max: 30 }],
  [P, "boîte de nuit", { min: 3, top: /soiree|boite|club|festi/ }],
  [P, "anniversaire saint germain", { min: 3, max: 250 }],
  [P, "resto avec enfants", { min: 1, max: 80 }],
  [P, "goûter", { min: 10, top: /cafe|patisserie|the|glacier/ }],
  [P, "glace", { min: 3, max: 40, top: /glac/ }],
  [P, "où boire un verre ce soir", { min: 10, top: /bar|verre|rooftop|cocktail|tapas/ }],
  [P, "resto japonais pas cher", { min: 5, tous: /japon|sushi|ramen|udon/, prix: 2 }],
  [P, "ouvert maintenant terrasse", { min: 2, max: 100 }],
  [P, "resto près de Bobigny", { min: 1, max: 10, autour: [...BOBIGNY] }],
  [P, "avenue de New York", { min: 1, max: 5, ville: "paris" }],
  [P, "paris brest", { max: 5, ville: "paris" }],
  [P, "italien marais", { min: 2, max: 30, top: /italien/ }],
  [P, "un verre à montmartre", { min: 2, top: /bar|verre|rooftop|cocktail|tapas|francais|soiree/ }],
  [P, "bistrot", { min: 10 }],
  [P, "mcdo", { max: 3 }],
  [P, "halal pas cher", { min: 1, prix: 2 }],
  [P, "chinois belleville", { min: 1, top: /chinois/ }],
  [P, "le train bleu", { min: 1, max: 5, premier: /train bleu/ }],
  [P, "bowling", { min: 10, tousCat: /activit|stand/, texte: /Pas encore de bowling dans Cozy Spots : voici d.autres activités/ }],
  [P, "kebab 11e", { max: 3 }],
  [NY, "new york", { min: 100, ville: "ny" }],
  [NY, "brunch", { min: 3, villeTete: "ny", top: /brunch|cafe|petit/ }],
  [NY, "brunch à paris", { min: 5, ville: "paris", label: /Paris/ }],
  [NY, "bar paris 11", { min: 3, max: 40, ville: "paris", arr: 11 }],
  [NY, "café 16e", { min: 3, ville: "paris", arr: 16, label: /Paris/, texte: /À Paris/ }],
  [NY, "pizza 11e", { min: 2, ville: "paris", arr: 11, label: /Paris/ }],
  [NY, "gare de Lyon", { min: 1, ville: "paris", label: /Paris/, autour: GARE_LYON }],
  [NY, "bastille", { min: 5, ville: "paris", label: /Paris/ }],
  [NY, "tour eiffel", { min: 1, ville: "paris", label: /Paris/ }],
  [NY, "resto marais", { min: 5, ville: "paris", label: /Paris/ }],
  [NY, "cocktail ny", { min: 1, ville: "ny" }],
  [NY, "bar à Lyon", { max: 10, texte: /Lyon/ }],
  [NY, "pizza", { min: 1, villeTete: "ny", top: /pizz|italien/ }],
  [NY, "kebab", { max: 3 }],
  [NY, "soho", { min: 1, ville: "ny" }],
  // « est » : le verbe n'est pas l'Est de Paris.
  [P, "on est 8 un resto italien", { min: 20, tous: /italien|pizz/, sansLabel: /\bEst\b/ }],
  [P, "mon copain est vegan", { min: 3, tous: /\bvege\b|vegan|vegetali(en|sme|ste)|vegetari|veggie/, sansLabel: /\bEst\b/ }],
  [P, "qui est bon en pizza", { min: 10, tous: /pizz/, sansLabel: /\bEst\b/ }],
  [P, "resto à l'est", { min: 10, label: /\bEst\b/ }],
  [P, "un verre dans l'est", { min: 5, label: /\bEst\b/ }],
  [P, "paris est", { min: 10, label: /\bEst\b/ }],
  [P, "est parisien", { min: 10, label: /\bEst\b/ }],
  [P, "est", { min: 10, label: /\bEst\b/ }],
  // Synonymes.
  [P, "un endroit sympa pour un premier rendez-vous", { min: 10, label: /romantique/ }],
  [P, "sympa pour un rencard", { min: 10, label: /romantique/ }],
  [P, "premier rdv", { min: 10, label: /romantique/ }],
  [P, "quelque chose à faire avec les gosses", { min: 1, tousCat: /activit|stand/, label: /enfants/ }],
  [P, "brunsh", { min: 3, top: /brunch|cafe/, label: /brunch/ }],
  [P, "brunsh a volonté", { min: 3, top: /brunch|cafe/, label: /brunch/ }],
  [P, "un truc à faire quand il pleut", { min: 10, tousCat: /activit|stand/, label: /activité/ }],
  [P, "activité", { min: 10, top: /activit|jeu|stand/ }],
  [P, "où emmener mes parents ce midi", { min: 10, max: 320, label: /classique/, aucunCat: /soiree|boire un verre|activite|stand|burger|bar a/ }],
  [P, "resto italien avec mes parents", { min: 5, tous: /italien|pizz/ }],
  [P, "j'ai faim", { min: 100, aucunCat: /soiree|activite|stand|boire un verre/ }],
  // Gastronomique / étoilé : des restaurants chers, les étoilés d'abord.
  ...["gastronomique", "étoilé", "table étoilée"].map((q) => [P, q, { min: 8, prixMin: 3, aucunCat: /soiree|activite|stand|boire un verre|bar a|festif/, aucun: /disneyland|raspoutine|matignon|boum boum/, top: /etoil|michelin|gastronom/ }]),
  // Des mots courts pris au milieu d'un autre (« immersif », « huile »).
  [P, "fruits de mer", { min: 5, tous: /fruits de mer|huitre|ecaill|poisson|produits de la mer/, aucun: /boum boum|medellin/, top: /fruits de mer|huitre/ }],
  [P, "huîtres", { min: 3, tous: /fruits de mer|huitre|ecaill|poisson|produits de la mer/, aucun: /boum boum|medellin/ }],
  // Une cuisine de région, pas un secteur.
  [P, "cuisine du sud-ouest", { min: 1, max: 12, tous: /sud.ouest|basque|gascon|perigord|cassoulet|confit/, sansLabel: /(^| · )Ouest\b/ }],
  [P, "cuisine alsacienne", { min: 1, max: 8, tous: /alsac|choucroute|flammekueche/ }],
  [P, "cuisine lyonnaise", { max: 8, tous: /lyonnais/ }],
  [P, "cuisine basque", { max: 8, tous: /basque/ }],
  [P, "resto sud ouest paris", { min: 0, max: 700 }],
  [P, "brasserie", { min: 10, max: 60, tous: /brasserie/ }],
  [P, "une vraie brasserie parisienne", { min: 10, max: 60, tous: /brasserie/, parmi: [/lipp/, 5] }],
  [P, "salon de thé", { min: 4, max: 30, top: /salon de the/, aucun: /bubble/, parmi: [/angelina/, 3] }],
  [P, "resto avec jardin", { min: 4, max: 30, tous: /jardin|\bcour\b|patio|terrasse ombragee|verdoy/, aucunCat: /soiree|rooftop|boire un verre|bar a/, parmi: [/cour jardin/, 4] }],
  [P, "dîner d'affaires 8e", { min: 3, arr: 8, prixMin: 3, aucun: /volonte|brunch/, aucunCat: /soiree|activite/ }],
  [P, "resto pas italien", { min: 100, aucunCat: /italien/, label: /sans italien/ }],
  // Un plat écarté n'écarte pas toute la cuisine (juges du 31/12) : les italiens sans pizza restent.
  [P, "pas de pizza ce soir", { min: 20, aucun: /pizz/, label: /sans pizza/, sansLabel: /sans italien/ }],
  ...["italien sans pizza", "italien mais pas de pizza", "italien sauf pizza"].map((q) => [P, q, { min: 10, tousCat: /italien/, aucun: /pizz/, label: /sans pizza/ }]),
  [P, "japonais sans sushi", { min: 10, tous: /japon/, aucun: /sushi/ }],
  [P, "mexicain sans tacos", { max: 5, aucun: /tacos/ }],
  // Une heure dite autrement.
  ...["bar ouvert à 2h du matin", "bar ouvert 2h du matin", "bar à 2 heures du mat"].map((q) => [P, q, { min: 20, ouvertA: 120, comme: "bar ouvert à 2h" }]),
  [P, "resto à 8h du soir", { min: 20, comme: "resto à 20h" }],
  [P, "bar à minuit", { min: 10, label: /ouvert à minuit/ }], [P, "ouvert à minuit", { min: 10, label: /ouvert à minuit/ }],
  [P, "petit dej avant 8h", { min: 1, ouvertA: 450, label: /ouvert avant 8h/ }], [P, "bar après 23h", { min: 10, label: /ouvert après 23h/ }],
  [P, "café dès 7h", { min: 1, label: /ouvert dès 7h/ }], [P, "petit dej ce matin", { min: 10, label: /brunch/ }],
  // Quartiers de New York et villes voisines, tapés depuis Paris.
  ...["brooklyn brunch", "brunch à brooklyn", "pizza brooklyn"].map((q) => [P, q, { min: 1, ville: "ny", label: /Brooklyn/ }]),
  [P, "brooklyn", { min: 20, ville: "ny" }], [P, "cocktails manhattan", { min: 3, ville: "ny", label: /Manhattan/ }],
  [P, "rooftop manhattan ouvert dimanche", { min: 1, ville: "ny", label: /Manhattan/ }], [NY, "brooklyn pizza", { min: 1, ville: "ny", label: /Brooklyn/ }],
  // Tour 4 (31/12) : « où sortir », le week-end, le réveillon, et ce que les fiches n'indiquent pas.
  ...["on va où ce soir", "où sortir ce soir", "que faire ce soir", "sortir ce soir"].map((q) => [P, q, { min: 5, label: /Ce soir/, pasTete: /Le Son des Guitares/ }]),
  ...["où sortir", "où sortir ce week-end", "sortir ce weekend"].map((q) => [P, q, { min: 20, label: /soirée/ }]),
  [P, "où aller dimanche", { min: 10, label: /dimanche/ }], [P, "ce week-end", { min: 100, label: /week-end/ }], [P, "où manger ce soir", { min: 20, label: /Ce soir/ }],
  ...["réveillon", "réveillon du 31", "nouvel an", "soirée nouvel an", "réveillon de la saint-sylvestre"].map((q) => [P, q, { min: 20, label: /soirée/, texte: /Le 31 décembre tombe un jeudi. Jour de fête/ }]),
  [P, "réveillon de noël", { min: 20, texte: /Le 24 décembre tombe/ }], [P, "nouvel an chinois", { min: 5, label: /chinois/ }],
  ...["bar sans alcool", "cocktail sans alcool"].map((q) => [P, q, { min: 20, texte: /n'indiquent pas les boissons sans alcool/ }]),
  ...["bar pour voir le match", "regarder le match", "bar foot"].map((q) => [P, q, { min: 20, texte: /n'indiquent pas où voir un match/ }]),
  [P, "bar avec billard", { min: 20, label: /verre/, texte: /le billard : demande/ }], [P, "babyfoot", { min: 20, texte: /le babyfoot : demande/ }], [P, "expo gratuite", { min: 5, label: /expo/, texte: /ce qui est gratuit/ }],
  ...["repas de famille", "repas de famille 10"].map((q) => [P, q, { min: 5, label: /famille/ }]), [P, "on est 12 dimanche midi", { min: 50, label: /dimanche midi/ }],
  [P, "blanquette", { min: 20, texte: /ce plat : demande/ }], [P, "accessible sans marches", { max: 0, texte: /fauteuil roulant/ }],
  // Tour 5 (31/12) : quartiers, métros et lieux connus ; activités avec des enfants.
  ...["quartier latin", "resto pas cher quartier latin", "latin quarter"].map((q) => [P, q, { min: 10, label: /Quartier latin/, sansLabel: /latino/ }]), [P, "soirée latine", { min: 1, label: /latino/ }],
  ...[["métro odéon", "Odéon"], ["strasbourg saint denis", "Strasbourg"], ["près des galeries lafayette", "Lafayette"], ["place d'italie", "Italie"], ["métro jaurès", "Jaurès"], ["denfert", "Denfert"], ["jardin du luxembourg", "Luxembourg"],
    ["parc des buttes chaumont", "Buttes"], ["madeleine", "Madeleine"], ["saint paul", "Saint-Paul"], ["bar gambetta", "Gambetta"], ["métro rome", "Rome"], ["porte de versailles", "Versailles"]].map(([q, l]) => [P, q, { min: 3, label: new RegExp(`autour .*${l}`) }]),
  ...["restaurants near notre dame", "restaurant near the louvre", "where to eat near notre dame", "dinner near opera", "lunch near eiffel tower", "food near louvre"].map((q) => [P, q, { min: 5, label: /autour/ }]),
  ...["resto île saint louis", "resto île de la cité", "bar île saint-louis", "resto métro temple"].map((q) => [P, q, { min: 1, max: 300, label: /autour/ }]), [P, "evjf", { min: 5, label: /soirée/ }],
  [P, "wine bar", { comme: "bar à vin" }], [P, "ice cream", { comme: "glace" }], [P, "where can i eat", { min: 50 }], [P, "dinner with a view", { min: 5, max: 200, label: /vue/ }], [NY, "wine bar", { min: 1, ville: "ny" }],
  [P, "italien place d'italie", { min: 1, tousCat: /italien/, label: /Italie/ }], [P, "drinks near louvre", { min: 10, label: /Louvre/ }], [P, "where to drink near louvre", { min: 10, label: /verre/ }],
  ...["que faire avec des enfants", "activité enfant"].map((q) => [P, q, { min: 10, premier: /fables/, tousCat: /activit/, aucun: /cocktail|alcool/ }]),
  // Tour 3 : une date n'est pas un arrondissement, un plat ou un quartier n'est plus oublié, et ce que les fiches ignorent est dit.
  [P, "brunch le 1er janvier", { min: 20, label: /vendredi/, sansLabel: /1er/, texte: /1er janvier tombe un vendredi. Jour de fête/ }],
  [P, "resto paris 1er", { min: 5, arr: 1 }], [P, "resto ouvert demain", { min: 50, label: /dimanche/ }],
  ...["un verre à la défense", "after work à la défense"].map((q) => [P, q, { max: 10, comme: "bar la défense" }]),
  [P, "resto sans porc", { min: 50, aucun: /cochon|porc\b|jambon/, texte: /demande au lieu/ }], [P, "italien sans fromage", { min: 10, tousCat: /italien/, aucun: /fromag/ }],
  [P, "café avec wifi", { min: 20, texte: /n'indiquent pas le wifi/ }], [P, "accessible en fauteuil roulant", { max: 0, texte: /fauteuil roulant : demande/ }],
  [P, "resto sans réservation", { min: 20, label: /sans réservation/, sansLabel: /en ligne/ }],
  ...["dim sum ce soir", "dim sum belleville"].map((q) => [P, q, { min: 1, max: 5, tous: /dim ?sum/ }]),
  [P, "drinks after 11pm", { min: 5, label: /après 23h/ }], [NY, "bar after midnight", { min: 5, tard: true, ville: "ny" }], [NY, "cheap eats", { min: 20, prix: 2 }],
  [NY, "japonais midtown", { min: 1, tous: /japon/, ville: "ny", label: /Midtown/ }], [NY, "brunch upper west side", { min: 1, label: /Upper West Side/ }],
  [NY, "resto harlem", { max: 10, ville: "ny", texte: /Harlem/, parDistance: true }], [P, "italien soho", { min: 1, ville: "ny", label: /SoHo/ }],
  [P, "déjeuner la défense", { max: 30, texte: /La Défense/ }], [P, "dejeuner a neuilly", { max: 60, texte: /Neuilly/ }],
  [P, "resto pas cher pas loin", { min: 20, prix: 2 }],
  [P, "resto ouvert à 15h", { min: 20, max: 560, ouvertA: 900, label: /15h/, texte: /sans horaires|horaires (pas )?(toujours )?connus/i }],
  // Un nom qu'on n'a pas : on le dit.
  [P, "Café de Flore", { texte: /« Café de Flore » n.est pas \(encore\) dans Cozy Spots/ }],
  [P, "Septime", { texte: /« Septime » n.est pas \(encore\) dans Cozy Spots/ }],
  [P, "Tour d'Argent", { texte: /« Tour d.Argent » n.est pas \(encore\) dans Cozy Spots/ }],
  [P, "Les Deux Magots", { texte: /n.est pas \(encore\) dans Cozy Spots/ }],
  ...["Romantique", "Resto italien pas cher", "Un resto sympa", "Terminus Nord", "Brunch", "Le Procope", "Chez Janou", "Un verre en terrasse", "Sushi à volonté"].map((q) => [P, q, { sansTexte: q === "Chez Janou" ? /zzzz/ : /pas \(encore\) dans Cozy Spots/ }]),
  // Repères.
  [P, "à côté de la Sorbonne pour manger", { min: 3, autour: [48.8487, 2.3431, 1500], label: /Sorbonne/ }],
  [P, "bar près de l'opéra", { min: 3, autour: [48.8719, 2.3316, 1500], label: /Opéra/ }],
  [P, "resto châtelet", { min: 3, autour: [48.8586, 2.347, 1600], label: /Châtelet/ }],
  [P, "resto montparnasse", { min: 3, autour: [48.8430, 2.3240, 1500], label: /Montparnasse/ }],
  [P, "resto panthéon", { min: 3, autour: [48.8462, 2.3458, 1500] }],
  [P, "resto notre-dame", { min: 3, autour: [48.853, 2.3499, 1500] }],
  // « ramène », « fraises », « place d'Italie » : un mot courant n'est pas un plat.
  ...["ramène moi un bon steak frites", "où ramener mes parents"].map((q) => [P, q, { min: 8, sansLabel: /ramen/ }]),
  [P, "gâteau aux fraises", { sansLabel: /léger/ }],
  [P, "resto place d'Italie", { sansLabel: /italien/ }],
  [P, "épicerie fine", { sansLabel: /épicé/ }],
  [P, "club sandwich", { sansLabel: /soirée/ }],
  // Noms avec des fautes : le bon lieu en tête, et jamais « pas encore dans Cozy Spots ».
  ...[["le procop", /^Le Procope/], ["le train blue", /Train Bleu/], ["la felicit", /Felicit/i], ["Le Tailevent", /Taillevent/], ["le barfleuri", /Bar Fleuri/i],
    ["Le Royalmonceau", /Royal ?Monceau/i], ["Elsworth", /Elisworth/], ["tailevent", /Taillevent/], ["librto", /Liberto/], ["elisorth", /Elisworth/]]
    .map(([q, nom]) => [P, q, { nom, sansTexte: /pas \(encore\) dans Cozy Spots/ }]),
  ...["la felic", "le proco", "le train b", "le taill"].map((q) => [P, q, { sansTexte: /pas \(encore\) dans Cozy Spots/ }]),
  ...["breizh cafe", "Breizh Cafe", "septime", "cafe de flore"].map((q) => [P, q, { texte: /n.est pas \(encore\) dans Cozy Spots/ }]),
  ...["resto japonai", "piza pas chere", "ramène moi un steak frites", "terasse au soleil"].map((q) => [P, q, { sansTexte: /pas \(encore\) dans Cozy Spots/ }]),
  // Négation : viande, poisson.
  ...["pas envie de viande", "sans viande", "pas de viande ce soir"].map((q) => [P, q, { min: 20, label: /sans viande/, aucunCat: /steak|viande|argentin|burger/, aucun: /steak|boeuf|pied de cochon|asado/, top: /\bvege\b|vegetari|vegetali(en|sme|ste)|vegan|veggie/ }]),
  ...["pas de poisson", "sans poisson"].map((q) => [P, q, { min: 20, label: /sans poisson/, aucun: /poisson|sushi|fruits de mer|huitre/ }]),
  // Allergies et régimes : seulement les fiches qui le disent.
  [P, "resto sans gluten", { min: 1, max: 12, tous: /gluten/, texte: /vérifie/i }],
  [NY, "sans gluten", { max: 0, texte: /Pas encore indiqué sur les fiches/ }],
  [P, "vegan", { min: 3, max: 60, tous: /vegan|vegetalien/ }],
  [P, "halal", { min: 1, max: 40, drapeau: "halal" }],
  [P, "casher", { min: 1, max: 200, drapeau: "kasher" }],
  // Bière, musique, boulangerie : les fiches qui en parlent.
  [P, "un bar à bières", { min: 1, max: 30, tous: /biere|beer|\bpub\b|brasserie artisanale|brassage/ }],
  [P, "bière artisanale", { max: 30, tous: /biere|beer|\bpub\b|brasserie artisanale|brassage/ }],
  [P, "bar avec de la musique live", { min: 1, max: 30, tous: /concert|musique|\blive\b|jazz|musicien|piano/ }],
  [P, "concert", { max: 30, tous: /concert|musique|\blive\b|jazz|musicien|piano/ }],
  [P, "boulangerie", { min: 1, max: 20, tous: /boulang|bakery/ }],
  // Mots et phrases ordinaires : jamais « pas encore dans Cozy Spots ».
  ...["chien", "piscine", "hammam", "coiffeur", "shopping", "bonjour", "quiz", "golf", "vélo", "citron", "macaron", "vanille", "tomate", "whisky", "yoga", "vacances", "evjf", "poussette", "climatisation", "croissant", "tickets restaurant", "quel", "quelq", "près de chez moi", "la piscine", "le golf", "les vacances", "chez le coiffeur",
    "Pas loin", "Un truc pas loin", "Coucou", "Surprends-moi", "Brunch avec mon chien", "Un bar avec des fléchettes", "Besoin d'un café", "Trouve-moi un burger", "Une crêpe au nutella", "Bar sportif", "Ce soir on sort", "Envie de tiramisu",
    "Chien", "Piscine", "Café Gourmand"].map((q) => [P, q, { sansTexte: /pas \(encore\) dans Cozy Spots/ }]),
  ...["Café de Flore", "Septime", "Tour d'Argent", "Breizh Café", "chez Gladines Inexistant", "Le Zzorglub"].map((q) => [P, q, { texte: /n.est pas \(encore\) dans Cozy Spots/ }]),
  [P, "jazz", { min: 1, parmi: [/mobster/, 60], sansTexte: /Pas encore indiqué/ }],
  [P, "parc", { premier: /parc/, pasTete: /^L.Arc/i }],
  [P, "cabaret", { pasTete: /La Cabane/i }],
  [P, "mariage", { pasTete: /Le Mirage/i }],
  [P, "noir", { pasTete: /^Nour/i }],
  [P, "jour", { pasTete: /^Nour/i }],
  [P, "thé", { min: 4, pasTete: /Hoxton/i, top: /the|cafe|patisserie/ }],
  [P, "un thé", { min: 4, pasTete: /Hoxton/i }],
  [P, "the hoxton", { premier: /hoxton/ }],
  ...["restau romantique pres de bastille", "restos romantiques près de bastille"].map((q) => [P, q, { min: 1, label: /romantique/, comme: "resto romantique près de bastille" }]),
  // 26/12 (nuit) : sans horaires à la suite, jusqu'à, afterwork, boîtes, activités en couple, plats rares.
  [P, "où danser ce soir", { min: 30, tousCat: /soiree/, label: /Ce soir/, texte: /Horaires à vérifier/i }],
  [P, "faire la fête ouvert maintenant", { min: 40, parmi: [/soiree/, 200], texte: /Horaires à vérifier/i }],
  [P, "où manger maintenant", { min: 20, label: /Ouvert maintenant/ }],
  [P, "bar ouvert jusqu'à 5h", { parmi: [/moloko/, 10], label: /jusqu'à 5h/ }],
  [P, "bar ouvert jusqu'à 2h", { min: 5, label: /jusqu'à 2h/ }],
  [P, "ouvert tard jusqu'à minuit", { min: 20, label: /jusqu'à minuit/ }],
  [P, "afterwork", { min: 10, label: /un verre/, top: /bar|verre|rooftop|cocktail|tapas/ }],
  [P, "afterwork ce soir", { min: 10, label: /un verre/ }],
  [P, "boîte techno", { min: 10, tousCat: /soiree/, texte: /techno.*pas encore indiqué/i }],
  [P, "boîte", { min: 10, tousCat: /soiree/ }],
  [P, "club", { min: 10, parmi: [/soiree/, 10] }],
  [P, "danser la salsa", { min: 10, tousCat: /soiree/, texte: /salsa.*pas encore indiqué/i }],
  [P, "boîte latino", { min: 1, tous: /latin/ }],
  [P, "soirée stand up", { min: 3, max: 6, tousCat: /stand/ }],
  [P, "brunch à volonté", { min: 3, parmi: [/volonte|buffet/, 1], texte: /Peu de fiches disent/ }],
  [P, "activité en couple", { min: 10, tousCat: /activit|stand/ }],
  [P, "activité originale en couple", { min: 10, tousCat: /activit|stand/ }],
  [P, "indien pas épicé", { min: 3, aucun: /epice\b|epicee|piment/, parmi: [/indien/, 5] }],
  [P, "pas épicé", { min: 20, aucun: /\bepicee?s?\b|piment/ }],
  [P, "marché de noël", { max: 0, texte: /Pas encore indiqué/ }],
  [P, "moules frites", { max: 0, texte: /Pas encore indiqué|Rien trouvé/ }],
  [P, "où manger des moules frites", { max: 0, texte: /Pas encore indiqué|Rien trouvé/ }],
  [P, "escargots", { min: 1, max: 5, tous: /escargot/ }],
  [P, "fondue savoyarde", { max: 3, tous: /savoyard|raclette/ }],
  [P, "where to eat french food", { min: 20, tousCat: /francais/ }],
  [P, "resto mexicain La Défense", { min: 1, sansTexte: /pas \(encore\) dans Cozy Spots/, parmi: [/mexicain/, 3] }],
  // « Ce soir » : les boîtes qui n'ouvrent qu'à 23h30-00h30 en font partie.
  ...["18:00", "22:00"].flatMap((h) => ["boîte ce soir", "où danser ce soir"].map((q) => [P, q, { heure: `2026-12-26T${h}`, contient: CLUBS, label: /Ce soir/ }])),
  [P, "boîte ouvert tard", { min: 10, contient: [/^le mirage/i], tousCat: /soiree/ }],
  [P, "boîte après minuit", { min: 10, contient: [/^le mirage/i], tousCat: /soiree/ }],
  [P, "bar ouvert jusqu'à 5h", { heure: "2026-12-27T03:00", min: 1, label: /jusqu'à 5h/, ouvertA: 299, contient: [/moloko/i] }],
  ...["comédie club", "comedy club", "comédie club ce soir"].map((q) => [P, q, { min: 3, max: 12, tousCat: /stand/ }]),
  ...["sushi vers bastille", "sushi du côté de bastille", "sushi autour de bastille"].map((q) => [P, q, { min: 1, comme: "sushi bastille" }]),
  // 30/12/2026 : « décor végétalisé » n'est pas végétarien ; « speak easy » n'est pas un steak.
  [P, "végétarien", { min: 3, tous: /\bvege\b|vegan|vegetali(en|sme|ste)|vegetari|veggie/ }],
  [P, "speak easy", { min: 2, label: /bar caché/ }],
  // 30/12/2026 : la ville reste comprise avec un prix ou « ouvert maintenant » ; une lettre de travers dans un mot clé.
  ...["resto pas cher boulogne", "resto pas trop cher à Boulogne", "resto ouvert maintenant boulogne", "bar pas cher montreuil", "resto pas cher neuilly", "restaurant à 15 euros vincennes"].map((q) => [P, q, { max: 60, texte: /Boulogne|Montreuil|Neuilly|Vincennes/ }]),
  ...[["sushy", "sushi"], ["cokctail", "cocktail"], ["italein pas cher", "italien pas cher"], ["restau pas chere ouvert maintenan", "restau pas cher ouvert maintenant"], ["un ver dans le 16eme", "un verre dans le 16eme"], ["sushy neuilly", "sushi neuilly"], ["burgger", "burger"]].map(([q, comme]) => [P, q, { min: 1, comme }]),
  [P, "musée avec les enfants", { min: 1, premier: /musee|museum|expo/, aucunCat: /italien/, aucun: /pizz/ }],
  // 26/12 (nuit, r11/h13) : boîtes ouvertes à 3h, titre qui suit la recherche, « cette nuit », rues, nom exact, près de moi.
  [P, "boîte ce soir", { heure: "2026-12-27T03:00", contient: [/^deflower/i, /raspoutine/i, /^le mirage/i, /^le g[aâ]te/i], label: /Ce soir/ }],
  [P, "boîte ce soir", { heure: "2026-12-27T05:00", min: 5, kick: /Ce soir à Paris/ }],
  [P, "sushi", { heure: "2026-12-27T05:00", min: 5, kick: /Ce matin à Paris/ }],
  [P, "boîte ce soir", { heure: "2026-12-26T18:00", etat: [/^le mirage/i, /ouvre cette nuit à 0h30/] }],
  [P, "boîte ce soir", { heure: "2026-12-26T10:00", etat: [/^le mirage/i, /ouvre demain à 0h30|ouvre cette nuit à 0h30|ouvre à/] }],
  [P, "resto pas cher rue de vaugirard", { max: 20, adresse: /rue de vaugirard/i, sansTexte: /Aucune adresse/ }],
  [P, "rue de vaugirard", { min: 1, max: 20, adresse: /rue de vaugirard/i }],
  [P, "resto rue du commerce", { texte: /Aucune adresse « rue du commerce »/i }],
  [P, "bar avenue parmentier", { min: 1, max: 20, adresse: /avenue parmentier/i }],
  [P, "resto bd saint germain", { min: 2, max: 60, adresse: /(boulevard|bd\.?) saint[- ]germain/i }],
  [P, "resto rue oberkampf ce soir", { min: 1, max: 40, adresse: /rue oberkampf/i, label: /Ce soir/ }],
  [P, "resto rue de Trifouillis", { texte: /Aucune adresse « rue de trifouillis »/i }],
  [P, "ma cantine", { ajoute: { name: "Ma Cantine", address: "3 rue de Test, 75011 Paris", arr: 11 }, nom: /^ma cantine$/i }],
  [P, "Ma Cantine", { ajoute: { name: "Ma Cantine", address: "3 rue de Test, 75011 Paris", arr: 11 }, nom: /^ma cantine$/i }],
  ...["resto calme pas cher près de chez moi", "resto pas cher autour de moi", "bar à côté", "resto près de moi"].map((q) => [P, q, { moi: [48.8534, 2.3333], min: 1, parDistance: true }]),
  ...["resto calme pas cher près de chez moi", "resto à côté", "bar autour de moi"].map((q) => [P, q, { max: 0, texte: /autorise la position/ }]),
  [P, "escape game entre amis", { min: 1, tousCat: /activit/, sansLabel: /festif/ }],
  [P, "bowling entre amis", { sansLabel: /festif/, aucunCat: /soiree/ }],
  [P, "soirée entre amis", { min: 10, label: /festif|soirée/ }],
  [P, "musée avec les enfants", { min: 4, premier: /musee|museum|expo/, tousCat: /activit/ }],
  // 26/12 (nuit, h16) : « quoi faire », activités dans Paris d'abord, expos et musées, bars cachés, déjeuner, « arc ».
  ...["quoi faire samedi après-midi à deux", "que faire ce week-end", "idée de sortie dimanche", "que faire cet après-midi", "une activité originale en couple", "quoi faire à deux"]
    .map((q) => [P, q, { min: 10, tousCat: /activit|stand/, teteParis: 5, pasTete: /disney|ast[ée]rix|urban jump/i, finit: /disney|ast[ée]rix/i, sansTexte: /pas \(encore\) dans|pas compris|Rien trouvé/ }]),
  ...["parc d'attractions", "un parc d'attraction à deux", "disney"].map((q) => [P, q, { min: 1, max: 4, premier: /disney|asterix/ }]),
  ...["une expo ou un musée sympa", "expo", "exposition", "musée", "un musée", "galerie d'art"].map((q) => [P, q, { min: 3, premier: /musee|museum|expo/, tousCat: /activit/, teteParis: 3 }]),
  [P, "Café des Musées", { premier: /cafe des musees/ }],
  ...["cocktails dans un bar caché", "bar secret", "speakeasy", "un bar caché"].map((q) => [P, q, { min: 3, max: 10, tous: /cache|secret|speakeasy|derriere/, aucunCat: /^resto|francais|japonais/, contient: [/secret 8/i, /mobster/i], pasTete: /^Cach[ée]$/ }]),
  [P, "resto caché", { min: 2, max: 12, contient: [/^cach[ée]$/i], tous: /cache|secret|speakeasy|derriere/ }],
  [P, "Caché", { premier: /cache/, nom: /^cach[ée]$/i }],
  ...["déjeuner en terrasse dans le marais", "dîner en terrasse", "manger en terrasse"].map((q) => [P, q, { min: 3, aucunCat: /glacier|salon de the|patisserie|boire un verre|activite/, label: /terrasse/ }]),
  [P, "arc", { min: 1, max: 15, premier: /l.arc/, aucun: /urban jump/ }],
  // 26/12 (nuit, h17/r15) : pots, midi et soir d'un jour, sur le pouce varié, spectacle, anniversaire, « Plus large », Marais.
  ...["pot de départ", "pot entre collègues"].map((q) => [P, q, { min: 10, top: /bar|verre|rooftop|cocktail|tapas/, aucunCat: /activit|stand/ }]),
  ...["pot de départ 15 personnes jeudi soir", "un verre en groupe jeudi soir"].map((q) => [P, q, { min: 10, top: /bar|verre|rooftop|cocktail|tapas/, aucunCat: /activit|stand/, creneau: [3, 1140, 1320], pastille: /^Ouvert jeudi soir$/ }]),
  [P, "restaurant romantique samedi midi pas trop cher", { min: 1, creneau: [5, 720, 840], aucun: /tzantza|perlouse|vert sauvage/, pastille: /^Ouvert samedi midi$/ }],
  [P, "resto samedi midi", { min: 20, creneau: [5, 720, 840], pastille: /^Ouvert samedi midi$/ }],
  [P, "resto dimanche soir", { min: 20, creneau: [6, 1140, 1320], pastille: /^Ouvert dimanche soir$/ }],
  [P, "bar samedi soir", { min: 10, creneau: [5, 1140, 1320], pastille: /^Ouvert samedi soir$/ }],
  [P, "brunch dimanche", { min: 5, pastille: /^Ouvert dimanche$/ }],
  ...["déjeuner rapide", "sandwich"].map((q) => [P, q, { min: 20, melange: [6, 3] }]),
  // Aucune fiche de Paris ne dit « salade » : on le dit, au lieu de « rien trouvé » ; dès qu'une fiche le dit, elle seule.
  [P, "salade à emporter", { min: 10, label: /sur le pouce/, texte: /mentionne encore « salade »/ }],
  [P, "salade", { min: 10, texte: /mentionne encore « salade »/ }],
  [P, "salade", { ajoute: { name: "Chez Feuille", address: "3 rue de Test, 75011 Paris", arr: 11, summary: "Grandes salades composées" }, min: 1, max: 1, tous: /salade/, label: /salade/ }],
  ...["spectacle", "spectacle ce soir", "one man show", "humour"].map((q) => [P, q, { min: 3, max: 12, tousCat: /stand/ }]),
  [P, "sortie ce week-end entre amis", { min: 10, pasTete: /ast[ée]rix|disney/i, finit: /disney|ast[ée]rix/i }],
  [P, "anniversaire de ma mère", { min: 20, label: /anniversaire/, aucunCat: /soiree|activite|stand|burger|street/, top: /calme|classique|institution|famil|romanti|intim|cosy|anniversaire|bistrot|francais/ }],
  [P, "anniversaire entre amis", { min: 20, label: /anniversaire/, top: /anniversaire|festi|ambiance|convivial|partag|tapas|groupe/ }],
  [P, "restaurant chic pas trop cher samedi midi", { texte: /Plus large/i }],
  [P, "le marais", { min: 10, villeTete: "paris", arrTete: [3, 4] }],
  [P, "Le Procope", { premier: /procope/, sansTexte: /Plus large/i }],
  // Fautes et écriture SMS.
  ...["pa cher", "pa chere", "pas chere", "pas chèr", "pas chers"].map((c) => [P, `resto ${c}`, { min: 3, prix: 2, label: /€/ }]),
  [P, "pa cher pres de chez moi", { moi: [48.8566, 2.3522], min: 1, prix: 2, label: /€/ }],
  [P, "resto pa chere dans le 20eme ouvert ce soir", { min: 1, prix: 2, arr: 20 }],
  [P, "resto terasse", { min: 5, label: /terrasse/ }],
  [P, "resto terrase 11 eme", { min: 1, arr: 11, label: /terrasse/ }],
  [P, "bar 20 eme", { min: 1, arr: 20 }],
  [P, "bar 20ème", { min: 1, arr: 20 }],
  [P, "quoi faire cet aprem", { min: 10, tousCat: /activit|stand/ }],
  [P, "koi faire cet apres midi", { min: 10, tousCat: /activit|stand/ }],
  [P, "brunch vegé", { min: 1, label: /végétarien/ }],
  [P, "resto veggie", { min: 1, label: /végétarien/ }],
  [P, "goutter", { min: 10, label: /sucré/, top: /cafe|patisserie|the|glacier/ }],
  [P, "ptit dej", { min: 3, label: /brunch/ }],
  // Lieu vide : les plus proches, avec un message.
  ...["gouter dans le 20e", "un gateau dans le 20e", "chocolat chaud et gateau dans le 20e", "un brunch veggie pour 4 ce matin dans le 20eme"].map((q) => [P, q, { min: 1, texte: /Rien dans le 20e : voici les plus proches/ }]),
  // Ados.
  ...["sortie avec des ados", "qu'est ce qu'on peut faire cet aprem avec des ados", "quoi faire cet après-midi avec 2 ados"].map((q) => [P, q, { min: 10, tousCat: /activit|stand/ }]),
  // « près de chez moi », « pas loin »…
  [P, "un resto pas cher pres de chez moi ce soir", { moi: [48.8566, 2.3522], min: 1, prix: 2, sansTexte: /pas compris/, label: /Près de moi/ }],
  [P, "un resto pres de chez moi ce midi", { moi: [48.8566, 2.3522], min: 1, sansTexte: /pas compris/ }],
  ...["bar pas loin", "bar à côté", "bar dans le coin", "bar pa loin"].map((q) => [P, q, { moi: [48.8566, 2.3522], min: 3, label: /Près de moi/, parDistance: true }]),
  [P, "bar pas loin de bastille", { min: 3, arrTete: [4, 11, 12], sansLabel: /Près de moi/ }],
  [P, "gouter pres de chez moi", { moi: [48.8566, 2.3522], min: 3, top: /patisserie|salon de the|glacier/, aucunCat: /francais|brasserie/ }],
  [P, "un gouter pas loin", { moi: [48.8566, 2.3522], min: 3, label: /Près de moi/, top: /patisserie|salon de the|glacier/ }],
];

let echecs = 0;
try {
  await new Promise((r) => setTimeout(r, 900));
  const br = await chromium.launch();
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, locale: "fr-FR", timezoneId: "Europe/Paris", serviceWorkers: "block" });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await ctx.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", Plugins: {} }; });
  const page = await ctx.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await page.clock.setFixedTime(new Date("2026-12-26T20:00:00+01:00"));
  await page.goto(`http://127.0.0.1:${PORT}/index.html`);
  await page.waitForFunction(() => typeof S !== "undefined" && S.places.length > 500 && document.querySelector("#gfQ"), null, { timeout: 20000 });
  for (const [ville, q, a] of CAS) {
    await page.clock.setFixedTime(new Date(`${a.heure || "2026-12-26T20:00"}:00+01:00`));
    const r = await page.evaluate(([ville, q, ouvertA, comme, ajoute, moi]) => {
      S.me = moi ? { lat: moi[0], lng: moi[1], t: Date.now(), acc: 20 } : null;
      S.places = S.places.filter((p) => p.id !== "u-test");
      if (ajoute) S.places.push({ id: "u-test", list: "paris", cat: "Restaurant", want: true, ...ajoute });
      GF.city = ville; GF.prec = false; GF.list = null; renderHome();
      const x = gfSearchRes(q);
      gfLiveSearch(q);
      return {
        pastilles: [...document.querySelectorAll("#home .gf-main .tag.open")].map((e) => e.textContent),
        kick: document.querySelector("#home .brand small").textContent,
        comme: comme ? gfSearchRes(comme).res.map((p) => p.name).join("|") : null,
        texte: document.querySelector("#home .gf-main").innerText,
        labels: x.labels.join(" · "),
        res: x.res.map((p) => ({ nom: p.name, adr: p.address || "", etat: openState(p)?.txt || "", m: moi && p.lat ? distM(S.me, p) : null, t: norm(`${p.cat} ${p.cuisine || ""} ${p.name} ${p.summary || ""} ${p.note || ""}`), prix: p.price, arr: p.arr, c: norm(`${p.cat} ${p.cuisine || ""}`), spans: hasOh(p) ? p.oh.map((d) => ohSpans(d)) : null, ouvertA: ouvertA == null ? null : openState(p, { day: ohWall(new Date(), OH_TZ.paris).day, m: ouvertA })?.open ?? null, ville: gfCityOf(p), lat: p.lat, lng: p.lng, tard: !!gfLate(p), halal: !!p.halal, kasher: !!p.kasher })),
      };
    }, [ville, q, a.ouvertA ?? null, a.comme ?? null, a.ajoute ?? null, a.moi ?? null]);
    const L = r.res, pb = [], n = L.length;
    const dist = (p, [lat, lng]) => (p.lat ? Math.hypot((p.lng - lng) * 73200, (p.lat - lat) * 111200) : Infinity);
    const tous = (f, quoi) => { const k = L.filter((p) => !f(p)); if (k.length) pb.push(`${quoi} : ${k.length} hors attente (ex. ${k[0].nom})`); };
    if (a.min != null && n < a.min) pb.push(`${n} résultats, au moins ${a.min}`);
    if (a.max != null && n > a.max) pb.push(`${n} résultats, au plus ${a.max}`);
    if (a.top) { const k = L.slice(0, 3).filter((p) => !a.top.test(p.t)); if (k.length) pb.push(`tête : ${k.map((p) => p.nom).join(", ")}`); }
    if (a.premier && !(n && a.premier.test(L[0].t))) pb.push(`premier : ${L[0]?.nom}`);
    if (a.villeTete && L.slice(0, 3).some((p) => p.ville !== a.villeTete)) pb.push("ville des premiers");
    if (a.tous) tous((p) => a.tous.test(p.t), "type");
    if (a.prix) tous((p) => p.prix && p.prix <= a.prix, "prix");
    if (a.prixMin) tous((p) => p.prix >= a.prixMin, "prix trop bas");
    if (a.aucun) tous((p) => !a.aucun.test(p.t), "à exclure");
    if (a.tousCat) tous((p) => a.tousCat.test(p.c), "catégorie");
    if (a.aucunCat) tous((p) => !a.aucunCat.test(p.c), "catégorie exclue");
    if (a.ouvertA != null) tous((p) => p.ouvertA !== false, "fermé à cette heure");
    if (a.creneau) tous((p) => !p.spans || p.spans[a.creneau[0]].some(([d, f]) => d < a.creneau[2] && f > a.creneau[1]), "fermé à ce moment");
    if (a.pastille && !(r.pastilles.length && r.pastilles.every((t) => a.pastille.test(t)))) pb.push(`pastilles « ${[...new Set(r.pastilles)].join(" / ")} »`);
    if (a.melange && new Set(L.slice(0, a.melange[0]).map((p) => p.c)).size < a.melange[1]) pb.push(`peu variés : ${L.slice(0, a.melange[0]).map((p) => p.c).join(", ")}`);
    if (a.arrTete && L.slice(0, 5).some((p) => !a.arrTete.includes(p.arr))) pb.push(`en tête hors quartier : ${L.slice(0, 5).map((p) => p.nom).join(", ")}`);
    if (a.parmi && !L.slice(0, a.parmi[1]).some((p) => a.parmi[0].test(p.t))) pb.push(`absent de la tête : ${a.parmi[0]} (${L.slice(0, a.parmi[1]).map((p) => p.nom).join(", ")})`);
    if (a.sansLabel && a.sansLabel.test(r.labels)) pb.push(`étiquettes « ${r.labels} »`);
    if (a.sansTexte && a.sansTexte.test(r.texte)) pb.push(`page : « ${r.texte.slice(0, 110).replace(/\n/g, " ")} »`);
    if (a.nom && !(n && a.nom.test(L[0].nom))) pb.push(`en tête : ${L[0]?.nom}`);
    if (a.pasTete && L.slice(0, 3).some((p) => a.pasTete.test(p.nom))) pb.push(`à ne pas mettre en tête : ${L.slice(0, 3).map((p) => p.nom).join(", ")}`);
    if (a.comme && L.map((p) => p.nom).join("|") !== r.comme) pb.push(`diffère de « ${a.comme} » (${L.slice(0, 3).map((p) => p.nom).join(", ")})`);
    if (a.drapeau) tous((p) => p[a.drapeau], a.drapeau);
    if (a.arr) tous((p) => p.arr === a.arr, "arrondissement");
    if (a.ville) tous((p) => p.ville === a.ville, "ville");
    if (a.autour) tous((p) => dist(p, a.autour) <= a.autour[2], "distance");
    for (const re of a.contient || []) if (!L.some((p) => re.test(p.nom))) pb.push(`manque ${re}`);
    if (a.teteParis && L.slice(0, a.teteParis).some((p) => !p.arr && !/\b750\d\d\b/.test(p.adr))) pb.push(`hors Paris en tête : ${L.slice(0, a.teteParis).map((p) => p.nom).join(", ")}`);
    if (a.finit && L.some((p, i) => a.finit.test(p.nom) && i < L.length - 3)) pb.push(`pas en fin de liste : ${a.finit}`);
    if (a.tard) tous((p) => p.tard, "tard");
    if (a.label && !a.label.test(r.labels)) pb.push(`étiquettes « ${r.labels} »`);
    if (a.texte && !a.texte.test(r.texte)) pb.push(`page : « ${r.texte.slice(0, 110).replace(/\n/g, " ")} »`);
    if (a.kick && !a.kick.test(r.kick)) pb.push(`titre « ${r.kick} »`);
    if (a.adresse) tous((p) => a.adresse.test(p.adr), "rue");
    if (a.etat && !L.some((p) => a.etat[0].test(p.nom) && a.etat[1].test(p.etat))) pb.push(`état « ${L.find((p) => a.etat[0].test(p.nom))?.etat} »`);
    if (a.parDistance && L.some((p, i) => i && p.m < L[i - 1].m - 1)) pb.push(`pas trié par distance (${L.slice(0, 4).map((p) => Math.round(p.m)).join(", ")})`);
    if (pb.length) echecs++;
    if (pb.length || process.env.VERBEUX) console.log(`${pb.length ? "ÉCHEC" : "ok   "} [${ville}] ${q} (${n}) ${pb.join(" | ")}${process.env.VERBEUX ? "  → " + L.slice(0, 3).map((p) => p.nom).join(" ; ") : ""}`);
  }
  if (erreurs.length) { echecs++; console.log("Erreurs JS :", erreurs.slice(0, 5)); }
  console.log(`\nScore : ${CAS.length - echecs}/${CAS.length}`);
  await br.close();
} finally { fin(); }
process.exit(echecs ? 1 : 0);
