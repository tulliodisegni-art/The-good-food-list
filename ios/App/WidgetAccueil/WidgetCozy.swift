import WidgetKit
import Security
import SwiftUI
import UIKit

// Widgets Cozy Spots sur l'écran d'accueil et l'écran verrouillé de l'iPhone : les adresses ouvertes autour de toi,
// et une de tes envies selon l'heure (un café le matin, à manger le midi et le soir, un verre la nuit).
// L'appli donne les adresses proches de ta dernière position avec leurs horaires (native.js → WidgetPont.swift) ;
// le widget calcule lui-même, d'heure en heure, ce qui est ouvert. Rien n'est lu sur internet.

// ---------- commun aux widgets des 3 applis ----------
// Le widget et l'appli partagent un trousseau (Keychain) : groupe « AppGroupe » de Info.plist.
// (Pas de dossier partagé App Group : la signature d'Apple dans le nuage ne sait pas le créer.)
let groupeApp = Bundle.main.object(forInfoDictionaryKey: "AppGroupe") as? String ?? ""
func lireFichier(_ nom: String) -> Data? {
    let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "widget",
                            kSecAttrAccount as String: nom, kSecAttrAccessGroup as String: groupeApp,
                            kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
    var r: CFTypeRef?
    return SecItemCopyMatching(q as CFDictionary, &r) == errSecSuccess ? r as? Data : nil
}
func lireDonnees<T: Decodable>(_ type: T.Type) -> T? {
    guard let data = lireFichier("donnees.json") else { return nil }
    return try? JSONDecoder().decode(T.self, from: data)
}
func photo(_ nom: String?) -> UIImage? {
    guard let nom = nom, !nom.isEmpty, let data = lireFichier(nom) else { return nil }
    return UIImage(data: data)
}
func cleJour(_ d: Date) -> String {
    let f = DateFormatter(); f.calendar = Calendar(identifier: .gregorian); f.locale = Locale(identifier: "fr_FR")
    f.dateFormat = "yyyy-MM-dd"; return f.string(from: d)
}
func lien(_ s: String) -> URL { URL(string: s) ?? URL(string: "about:blank")! }
extension Color {
    init(hex: UInt32, alpha: Double = 1) {
        self.init(.sRGB, red: Double((hex >> 16) & 0xff) / 255, green: Double((hex >> 8) & 0xff) / 255, blue: Double(hex & 0xff) / 255, opacity: alpha)
    }
}
extension View {
    // iOS 17 exige un fond déclaré avec containerBackground ; avant, un simple fond
    @ViewBuilder func fondWidget<V: View>(_ fond: V) -> some View {
        if #available(iOSApplicationExtension 17.0, *) { self.containerBackground(for: .widget) { fond } }
        else { self.background(fond) }
    }
}
extension WidgetConfiguration {
    func sansMarges() -> some WidgetConfiguration {
        if #available(iOSApplicationExtension 17.0, *) { return self.contentMarginsDisabled() }
        else { return self }
    }
}

// ---------- données ----------
struct Lieu: Codable, Hashable {
    var id: String; var nom: String; var genre: String?; var oh: [String]?; var env: [String]?; var dist: Int?; var photo: String?
}
struct DonneesCozy: Codable { var position: Bool?; var proches: [Lieu]?; var envies: [Lieu]? }
struct EntreeCozy: TimelineEntry { let date: Date; let donnees: DonneesCozy? }

let exempleCozy = DonneesCozy(position: true, proches: [
    Lieu(id: "", nom: "Café des Musées", genre: "Français", oh: nil, env: ["manger"], dist: 350, photo: nil),
    Lieu(id: "", nom: "Sonata", genre: "Pizzeria", oh: nil, env: ["manger"], dist: 600, photo: nil),
    Lieu(id: "", nom: "Clint", genre: "Bar à vin", oh: nil, env: ["verre"], dist: 900, photo: nil)], envies: [])

// Horaires : 7 jours du lundi au dimanche, « 12:00-14:30,19:00-22:30 » ou « » (fermé). Même calcul que plus.js.
func creneaux(_ s: String) -> [(Int, Int)] {
    s.split(separator: ",").compactMap { c in
        let p = c.trimmingCharacters(in: .whitespaces).split(separator: "-")
        guard p.count == 2, let a = minutes(String(p[0])), var b = minutes(String(p[1])) else { return nil }
        if b <= a { b += 1440 }
        return (a, b)
    }
}
func minutes(_ t: String) -> Int? {
    let p = t.split(separator: ":"); guard p.count == 2, let h = Int(p[0]), let m = Int(p[1]) else { return nil }; return h * 60 + m
}
func ouvert(_ l: Lieu, _ d: Date) -> Bool {
    guard let oh = l.oh, oh.count == 7 else { return false }
    let cal = Calendar.current
    let jour = (cal.component(.weekday, from: d) + 5) % 7, m = cal.component(.hour, from: d) * 60 + cal.component(.minute, from: d)
    let veille = creneaux(oh[(jour + 6) % 7]).filter { $0.1 > 1440 }.map { ($0.0 - 1440, $0.1 - 1440) }
    return (creneaux(oh[jour]) + veille).contains { m >= $0.0 && m < $0.1 }
}
func distLisible(_ m: Int?) -> String {
    guard let m = m else { return "" }
    if m < 950 { return "\(max(50, Int((Double(m) / 50).rounded()) * 50)) m" }
    return String(format: "%.1f km", Double(m) / 1000).replacingOccurrences(of: ".", with: ",")
}
func ouverts(_ d: DonneesCozy?, _ date: Date) -> [Lieu] { (d?.proches ?? []).filter { ouvert($0, date) } }
// Petit widget : une envie ouverte qui va avec l'heure, sinon une adresse proche ouverte avec photo
func envieDuMoment(_ d: DonneesCozy?, _ date: Date) -> (Lieu, String)? {
    let h = Calendar.current.component(.hour, from: date)
    let (cle, titre): (String, String) = h >= 6 && h < 11 ? ("cafe", "Un café ?") : h >= 11 && h < 15 ? ("manger", "Ce midi ?")
        : h >= 15 && h < 18 ? ("cafe", "Une pause ?") : h >= 18 && h < 22 ? ("manger", "Ce soir ?") : ("verre", "Un verre ?")
    let jour = Calendar.current.ordinality(of: .day, in: .era, for: date) ?? 0
    let envies = (d?.envies ?? []).filter { $0.oh == nil || ouvert($0, date) }
    let bonnes = envies.filter { ($0.env ?? []).contains(cle) }
    let pool = (bonnes.isEmpty ? envies : bonnes).sorted { $0.id < $1.id }
    if !pool.isEmpty { return (pool[jour % pool.count], bonnes.isEmpty ? "Une de tes envies" : titre) }
    let proches = ouverts(d, date).filter { $0.photo != nil }
    let bonsProches = proches.filter { ($0.env ?? []).contains(cle) }
    if let l = (bonsProches.first ?? proches.first) { return (l, bonsProches.isEmpty ? "Ouvert près de toi" : titre) }
    return nil
}

struct ProviderCozy: TimelineProvider {
    func placeholder(in context: Context) -> EntreeCozy { EntreeCozy(date: Date(), donnees: exempleCozy) }
    func getSnapshot(in context: Context, completion: @escaping (EntreeCozy) -> Void) {
        let d = lireDonnees(DonneesCozy.self)
        completion(EntreeCozy(date: Date(), donnees: d == nil && context.isPreview ? exempleCozy : d))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<EntreeCozy>) -> Void) {
        let d = lireDonnees(DonneesCozy.self), cal = Calendar.current, maintenant = Date()
        // toutes les demi-heures pendant 24 h : les adresses ouvrent et ferment
        var dates = [maintenant]
        let m = cal.component(.minute, from: maintenant)
        if var t = cal.date(byAdding: .minute, value: m < 30 ? 30 - m : 60 - m, to: maintenant) {
            t = cal.date(bySetting: .second, value: 0, of: t) ?? t
            for i in 0..<48 { if let x = cal.date(byAdding: .minute, value: 30 * i, to: t) { dates.append(x) } }
        }
        completion(Timeline(entries: dates.map { EntreeCozy(date: $0, donnees: d) }, policy: .atEnd))
    }
}

// ---------- apparence : bleu nuit et or de Cozy Spots ----------
let czNuit = Color(hex: 0x14224A), czOr = Color(hex: 0xD9B45A), czCreme = Color(hex: 0xF5EFE2), czVert = Color(hex: 0x8FD9A8)
func lienLieu(_ id: String) -> URL { lien(id.isEmpty ? "cozyspots://ouvrir" : "cozyspots://lieu?id=" + (id.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? "")) }

struct Vignette: View {
    let lieu: Lieu
    var body: some View {
        if let img = photo(lieu.photo) { Image(uiImage: img).resizable().scaledToFill() }
        else {
            ZStack {
                Color(hex: 0x2A3D78)
                Text(String(lieu.nom.prefix(1)).uppercased()).font(.system(size: 15, weight: .bold, design: .serif)).foregroundColor(czCreme)
            }
        }
    }
}

struct VueCozy: View {
    @Environment(\.widgetFamily) var famille
    let entree: EntreeCozy

    var body: some View {
        if #available(iOSApplicationExtension 16.0, *), famille == .accessoryRectangular { verrouille }
        else if #available(iOSApplicationExtension 16.0, *), famille == .accessoryCircular { rond }
        else if famille == .systemMedium { moyen }
        else { petit }
    }

    var liste: [Lieu] { ouverts(entree.donnees, entree.date) }
    var sansPosition: Bool { entree.donnees == nil || entree.donnees?.position == false }

    var moyen: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline) {
                Text("Ouvert près de toi").font(.system(size: 18, weight: .regular, design: .serif)).foregroundColor(czCreme)
                Spacer()
                Text("COZY SPOTS").font(.system(size: 9.5, weight: .bold)).foregroundColor(czOr)
            }
            if liste.isEmpty {
                Spacer(minLength: 0)
                Text(sansPosition ? "Ouvre Cozy Spots et active ta position pour voir les adresses autour de toi."
                                  : "Rien d'ouvert tout près pour l'instant.")
                    .font(.system(size: 13)).foregroundColor(czCreme.opacity(0.8))
                Spacer(minLength: 0)
            }
            ForEach(liste.prefix(3), id: \.self) { l in
                Link(destination: lienLieu(l.id)) {
                    HStack(spacing: 10) {
                        Vignette(lieu: l).frame(width: 30, height: 30).clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                        VStack(alignment: .leading, spacing: 0) {
                            Text(l.nom).font(.system(size: 13.5, weight: .bold)).foregroundColor(czCreme).lineLimit(1)
                            Text([l.genre ?? "", distLisible(l.dist)].filter { !$0.isEmpty }.joined(separator: ", "))
                                .font(.system(size: 11.5)).foregroundColor(czCreme.opacity(0.7)).lineLimit(1)
                        }
                        Spacer(minLength: 4)
                        Text("Ouvert").font(.system(size: 11, weight: .bold)).foregroundColor(czVert)
                    }
                }
            }
            if !liste.isEmpty { Spacer(minLength: 0) }
        }
        .padding(.horizontal, 14).padding(.vertical, 11)
        .fondWidget(czNuit)
    }

    var petit: some View {
        Group {
            if let choix = envieDuMoment(entree.donnees, entree.date) {
                let l = choix.0, titre = choix.1
                ZStack(alignment: .bottomLeading) {
                    GeometryReader { g in Vignette(lieu: l).frame(width: g.size.width, height: g.size.height).clipped() }
                    LinearGradient(colors: [czNuit.opacity(0.05), czNuit.opacity(0.94)], startPoint: UnitPoint(x: 0.5, y: 0.3), endPoint: .bottom)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(titre.uppercased()).font(.system(size: 10, weight: .bold)).foregroundColor(czOr)
                        Text(l.nom).font(.system(size: 19, weight: .regular, design: .serif)).foregroundColor(.white).lineLimit(2).minimumScaleFactor(0.75)
                        Text([l.genre ?? "", distLisible(l.dist)].filter { !$0.isEmpty }.joined(separator: ", "))
                            .font(.system(size: 11)).foregroundColor(.white.opacity(0.85)).lineLimit(1)
                    }
                    .padding(12)
                }
                .widgetURL(lienLieu(l.id))
            } else {
                VStack(alignment: .leading, spacing: 6) {
                    Text("COZY SPOTS").font(.system(size: 10, weight: .bold)).foregroundColor(czOr)
                    Text("Touche le cœur d'une adresse pour la retrouver ici.").font(.system(size: 14, design: .serif)).foregroundColor(czCreme)
                }
                .padding(14)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                .widgetURL(lien("cozyspots://ouvrir"))
            }
        }
        .fondWidget(czNuit)
    }

    var verrouille: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text("Ouvert près de toi").font(.system(size: 13, weight: .bold))
            if liste.isEmpty { Text(sansPosition ? "Active ta position" : "Rien tout près").font(.system(size: 14)) }
            ForEach(liste.prefix(2), id: \.self) { l in
                Text([l.nom, distLisible(l.dist)].filter { !$0.isEmpty }.joined(separator: ", ")).font(.system(size: 14)).lineLimit(1)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .fondWidget(Color.clear)
        .widgetURL(lienLieu(liste.first?.id ?? ""))
    }

    var rond: some View {
        VStack(spacing: 0) {
            Text("\(liste.count)").font(.system(size: 22, weight: .bold))
            Text(liste.count > 1 ? "ouverts" : "ouvert").font(.system(size: 10))
        }
        .fondWidget(Color.clear)
        .widgetURL(lien("cozyspots://ouvrir"))
    }
}

struct WidgetCozy: Widget {
    var familles: [WidgetFamily] {
        if #available(iOSApplicationExtension 16.0, *) { return [.systemSmall, .systemMedium, .accessoryRectangular, .accessoryCircular] }
        return [.systemSmall, .systemMedium]
    }
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "CozyOuvert", provider: ProviderCozy()) { e in VueCozy(entree: e) }
            .configurationDisplayName("Ouvert près de toi")
            .description("Les bonnes adresses ouvertes autour de toi, et tes envies selon l'heure.")
            .supportedFamilies(familles)
            .sansMarges()
    }
}

@main
struct WidgetsCozy: WidgetBundle {
    var body: some Widget { WidgetCozy() }
}
