import UIKit
import WebKit
import UniformTypeIdentifiers
import Security

// « Partager › Cozy Spots » (Instagram, TikTok, Safari, Notes…) : une fenêtre par-dessus l'appli d'où l'on partage.
// On reste dans l'appli d'origine : Apple ne permet pas à une extension « Partager » d'ouvrir son appli.
// 24/12/2026 (demande de Tullio, « pareil que Mijonote ») : la fenêtre montre la vraie page Ajouter de Cozy Spots.
// - Les fichiers web de l'appli sont copiés dans l'extension (dossier « public », ressource de la cible Partage dans
//   project.pbxproj) et servis à l'adresse capacitor://localhost, la même que dans l'appli : la fonction « ia » de Supabase
//   n'accepte que les origines de l'appli et du site.
// - La page (fenetre.js, mode window.GF_FENETRE) lit le partage avec l'IA, remplit la fiche, on peut la modifier.
// - « Ajouter » : la page nous donne la fiche, rangée dans le trousseau partagé avec l'appli (service « partage »,
//   texte « fiche:{…} ») ; Cozy Spots l'ajoute à sa prochaine ouverture (native.js › recevoirFenetre). La page de la
//   fenêtre a son propre stockage, pas celui de l'appli : elle n'écrit rien chez elle. Pas besoin de compte ici.
// - L'appli nous laisse l'accord pour l'IA, les lectures du mois et le thème (service « partage-ctx », WidgetPont.swift).
// - Fermer pendant une lecture : on garde son numéro (« job:{…} »), l'appli la reprend à l'ouverture (aiResume).
//   Fermer sans avoir ajouté : le lien ou le texte partagé est gardé « à compléter » (« fiche:{…} »).
// Sans les fichiers web (ancien build), on revient à la petite fenêtre d'avant : le lien est gardé pour la prochaine ouverture.
class ShareViewController: UIViewController, WKScriptMessageHandler, WKUIDelegate, WKNavigationDelegate {
    private var texte = ""
    private let carte = UIView()
    private let barre = UIView()
    private let titre = UILabel()
    private let bFermer = UIButton(type: .system)
    private let roue = UIActivityIndicatorView(style: .medium)
    private let message = UILabel()
    private let bEnregistrer = UIButton(type: .system)
    private var web: WKWebView?
    private var lu = false
    private var fini = false

    private var groupe: String { Bundle.main.object(forInfoDictionaryKey: "AppGroupe") as? String ?? "" }
    private var racine: URL? {
        guard let u = Bundle.main.url(forResource: "public", withExtension: nil),
              FileManager.default.fileExists(atPath: u.appendingPathComponent("index.html").path) else { return nil }
        return u
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor.black.withAlphaComponent(0.35)

        carte.backgroundColor = .systemBackground
        carte.layer.cornerRadius = 18
        carte.clipsToBounds = true
        carte.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(carte)

        titre.text = "Ajouter à Cozy Spots"
        titre.font = .systemFont(ofSize: 17, weight: .bold)
        titre.textColor = .label
        bFermer.setTitle("Fermer", for: .normal)
        bFermer.titleLabel?.font = .systemFont(ofSize: 17, weight: .semibold)
        bFermer.addTarget(self, action: #selector(fermer), for: .touchUpInside)
        roue.hidesWhenStopped = true
        message.font = .systemFont(ofSize: 15)
        message.textColor = .secondaryLabel
        message.numberOfLines = 0
        message.textAlignment = .center
        message.text = "Lecture du partage…"
        bEnregistrer.setTitle("Enregistrer", for: .normal)
        bEnregistrer.titleLabel?.font = .systemFont(ofSize: 17, weight: .semibold)
        bEnregistrer.backgroundColor = .systemBlue
        bEnregistrer.setTitleColor(.white, for: .normal)
        bEnregistrer.layer.cornerRadius = 12
        bEnregistrer.isHidden = true
        bEnregistrer.addTarget(self, action: #selector(garderSeulement), for: .touchUpInside)

        [barre, titre, bFermer, roue, message, bEnregistrer].forEach { $0.translatesAutoresizingMaskIntoConstraints = false }
        carte.addSubview(barre)
        barre.addSubview(titre)
        barre.addSubview(bFermer)
        carte.addSubview(roue)
        carte.addSubview(message)
        carte.addSubview(bEnregistrer)

        NSLayoutConstraint.activate([
            carte.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            carte.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            carte.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            carte.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 12),
            barre.topAnchor.constraint(equalTo: carte.topAnchor),
            barre.leadingAnchor.constraint(equalTo: carte.leadingAnchor),
            barre.trailingAnchor.constraint(equalTo: carte.trailingAnchor),
            barre.heightAnchor.constraint(equalToConstant: 52),
            titre.leadingAnchor.constraint(equalTo: barre.leadingAnchor, constant: 18),
            titre.centerYAnchor.constraint(equalTo: barre.centerYAnchor),
            bFermer.trailingAnchor.constraint(equalTo: barre.trailingAnchor, constant: -16),
            bFermer.centerYAnchor.constraint(equalTo: barre.centerYAnchor),
            titre.trailingAnchor.constraint(lessThanOrEqualTo: bFermer.leadingAnchor, constant: -12),
            roue.centerXAnchor.constraint(equalTo: carte.centerXAnchor),
            roue.topAnchor.constraint(equalTo: barre.bottomAnchor, constant: 40),
            message.topAnchor.constraint(equalTo: roue.bottomAnchor, constant: 14),
            message.leadingAnchor.constraint(equalTo: carte.leadingAnchor, constant: 24),
            message.trailingAnchor.constraint(equalTo: carte.trailingAnchor, constant: -24),
            bEnregistrer.topAnchor.constraint(equalTo: message.bottomAnchor, constant: 20),
            bEnregistrer.leadingAnchor.constraint(equalTo: carte.leadingAnchor, constant: 24),
            bEnregistrer.trailingAnchor.constraint(equalTo: carte.trailingAnchor, constant: -24),
            bEnregistrer.heightAnchor.constraint(equalToConstant: 50),
        ])
        roue.startAnimating()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        if lu { return }
        lu = true
        Task { @MainActor in
            self.texte = await self.lirePartage()
            if self.texte.isEmpty {
                self.roue.stopAnimating()
                self.message.text = "Rien à ajouter dans ce partage."
                return
            }
            if let r = self.racine { self.ouvrirPage(r) } else {
                // ancien fonctionnement : on garde le lien, l'appli le lit à sa prochaine ouverture
                self.roue.stopAnimating()
                self.message.text = self.texte
                self.bEnregistrer.isHidden = false
            }
        }
    }

    // ---------- la page de l'appli ----------
    private func ouvrirPage(_ racine: URL) {
        let conf = WKWebViewConfiguration()
        conf.setURLSchemeHandler(Fichiers(racine: racine), forURLScheme: "capacitor")
        let c = WKUserContentController()
        c.add(Relais(self), name: "cozy")
        c.addUserScript(WKUserScript(source: preparation(), injectionTime: .atDocumentStart, forMainFrameOnly: true))
        conf.userContentController = c
        conf.allowsInlineMediaPlayback = true
        let w = WKWebView(frame: .zero, configuration: conf)
        w.isOpaque = false
        w.backgroundColor = .clear
        w.scrollView.backgroundColor = .clear
        w.uiDelegate = self
        w.navigationDelegate = self
        w.alpha = 0
        w.translatesAutoresizingMaskIntoConstraints = false
        carte.insertSubview(w, belowSubview: roue)
        NSLayoutConstraint.activate([
            w.topAnchor.constraint(equalTo: barre.bottomAnchor),
            w.leadingAnchor.constraint(equalTo: carte.leadingAnchor),
            w.trailingAnchor.constraint(equalTo: carte.trailingAnchor),
            w.bottomAnchor.constraint(equalTo: carte.bottomAnchor),
        ])
        web = w
        var u = URLComponents()
        u.scheme = "capacitor"
        u.host = "localhost"
        u.path = "/index.html"
        u.queryItems = [URLQueryItem(name: "texte", value: texte)]
        u.fragment = "ajouter"
        guard let url = u.url else { return }
        w.load(URLRequest(url: url))
    }

    // Avant tout script de la page : le mode fenêtre et ce que l'appli nous a laissé (accord IA, lectures du mois, thème).
    // Les lectures : on garde le plus grand compte de chaque mois, l'appli n'a peut-être pas encore vu celles d'ici.
    private func preparation() -> String {
        var ctx = "{}"
        if let d = lire("partage-ctx", "ctx"), let o = try? JSONSerialization.jsonObject(with: d) as? [String: String],
           let j = try? JSONSerialization.data(withJSONObject: o), let s = String(data: j, encoding: .utf8) { ctx = s }
        return """
        window.GF_FENETRE = { v: 1 };
        (function (c) { try {
          for (var k in c) {
            if (/^gfl\\.(aiLectures|aiLuAccueil|aiLuPlus)$/.test(k)) {
              var a = {}, b = {}; try { a = JSON.parse(localStorage.getItem(k) || "{}") || {}; } catch (e) {} try { b = JSON.parse(c[k]) || {}; } catch (e) {}
              var t = new Date(), m = t.getFullYear() + "-" + ("0" + (t.getMonth() + 1)).slice(-2), n = Math.max(+a[m] || 0, +b[m] || 0), o = {}; o[m] = n;
              localStorage.setItem(k, JSON.stringify(o));
            } else if (/^gfl\\.(aiOk|theme|owner|plus|cozyCles)$/.test(k)) localStorage.setItem(k, c[k]);
            else if (k === "gfl.aiDebut" && +c[k] > 0) { var d0 = +localStorage.getItem(k) || 0; localStorage.setItem(k, String(d0 ? Math.min(d0, +c[k]) : +c[k])); }
          }
        } catch (e) {} })(\(ctx));
        """
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        roue.stopAnimating()
        message.isHidden = true
        UIView.animate(withDuration: 0.2) { webView.alpha = 1 }
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { pageRatee() }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { pageRatee() }
    private func pageRatee() {
        if fini { return }
        web?.removeFromSuperview()
        web = nil
        roue.stopAnimating()
        message.isHidden = false
        message.text = texte
        bEnregistrer.isHidden = false
    }

    // On reste sur la page de l'appli : un lien vers ailleurs (site d'un resto…) ne s'ouvre pas dans la fenêtre.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let s = action.request.url?.scheme ?? ""
        decisionHandler(s == "capacitor" || s == "about" || s == "blob" || s == "data" || action.targetFrame?.isMainFrame == false ? .allow : .cancel)
    }
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? { nil }

    // confirm() et alert() de la page (accord pour l'IA, adresse déjà dans Cozy Spots)
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(a, animated: true)
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "Annuler", style: .cancel) { _ in completionHandler(false) })
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        present(a, animated: true)
    }

    // ---------- ce que la page nous donne (fenetre.js › gfFenetre) ----------
    func userContentController(_ userContentController: WKUserContentController, didReceive m: WKScriptMessage) {
        guard let o = m.body as? [String: Any], let type = o["type"] as? String else { return }
        switch type {
        case "fiche":
            guard let f = o["fiche"] as? String, f.utf8.count < 200_000 else { return }
            let ok = garder("fiche:" + f) != nil
            termine(ok ? ((o["message"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "C'est gardé") : nil)
        case "garder": // lien « à compléter » rangé sans fermer la fenêtre (lectures gratuites épuisées)
            guard let f = o["fiche"] as? String, f.utf8.count < 200_000 else { return }
            _ = garder("fiche:" + f)
        case "lecture":
            if let mois = o["mois"] as? String, mois.range(of: "^\\d{4}-\\d{2}$", options: .regularExpression) != nil { _ = garder("lecture:" + mois) }
        case "accord":
            _ = garder("accord:" + (((o["ok"] as? Bool) ?? false) ? "1" : "0"))
        default: break
        }
    }

    // « Ajouter » touché dans la page : on le dit, puis la fenêtre se ferme.
    private func termine(_ texteOk: String?) {
        fini = true
        let voile = UIView()
        voile.backgroundColor = .systemBackground
        voile.translatesAutoresizingMaskIntoConstraints = false
        let l = UILabel()
        l.numberOfLines = 0
        l.textAlignment = .center
        l.translatesAutoresizingMaskIntoConstraints = false
        let a = NSMutableAttributedString(string: (texteOk.map { $0 + " ✓" } ?? "Pas pu l'enregistrer") + "\n",
                                          attributes: [.font: UIFont.systemFont(ofSize: 20, weight: .bold), .foregroundColor: UIColor.label])
        a.append(NSAttributedString(string: texteOk != nil ? "Il apparaîtra dans Cozy Spots à sa prochaine ouverture." : "Copie le lien, puis colle-le dans Cozy Spots › Ajouter.",
                                    attributes: [.font: UIFont.systemFont(ofSize: 15), .foregroundColor: UIColor.secondaryLabel]))
        l.attributedText = a
        voile.addSubview(l)
        carte.addSubview(voile)
        NSLayoutConstraint.activate([
            voile.topAnchor.constraint(equalTo: barre.bottomAnchor), voile.bottomAnchor.constraint(equalTo: carte.bottomAnchor),
            voile.leadingAnchor.constraint(equalTo: carte.leadingAnchor), voile.trailingAnchor.constraint(equalTo: carte.trailingAnchor),
            l.centerYAnchor.constraint(equalTo: voile.centerYAnchor, constant: -60),
            l.leadingAnchor.constraint(equalTo: voile.leadingAnchor, constant: 28), l.trailingAnchor.constraint(equalTo: voile.trailingAnchor, constant: -28),
        ])
        if texteOk != nil {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.8) { [weak self] in self?.fin() }
        }
    }

    // ---------- trousseau partagé avec l'appli ----------
    private func lire(_ service: String, _ nom: String) -> Data? {
        if groupe.isEmpty { return nil }
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
                                kSecAttrAccessGroup as String: groupe, kSecAttrAccount as String: nom,
                                kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
        var r: CFTypeRef?
        return SecItemCopyMatching(q as CFDictionary, &r) == errSecSuccess ? r as? Data : nil
    }

    // Rangé sous le service « partage » (le widget, lui, utilise « widget ») ; le nom commence par l'heure pour garder l'ordre.
    private func garder(_ t: String) -> String? {
        if groupe.isEmpty { return nil }
        let nom = String(format: "%013.0f", Date().timeIntervalSince1970 * 1000) + "-" + UUID().uuidString.prefix(8)
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "partage",
                                kSecAttrAccessGroup as String: groupe, kSecAttrAccount as String: nom,
                                kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock,
                                kSecValueData as String: Data(t.utf8)]
        return SecItemAdd(q as CFDictionary, nil) == errSecSuccess ? nom : nil
    }

    private func lirePartage() async -> String {
        var morceaux: [String] = []
        let items = (extensionContext?.inputItems as? [NSExtensionItem]) ?? []
        for item in items {
            if let t = item.attributedContentText?.string, !t.isEmpty { morceaux.append(t) }
            for p in item.attachments ?? [] {
                if p.hasItemConformingToTypeIdentifier(UTType.url.identifier),
                   let v = try? await p.loadItem(forTypeIdentifier: UTType.url.identifier) {
                    if let u = v as? URL { morceaux.append(u.absoluteString) }
                    else if let s = v as? String { morceaux.append(s) }
                } else if p.hasItemConformingToTypeIdentifier(UTType.plainText.identifier),
                          let v = try? await p.loadItem(forTypeIdentifier: UTType.plainText.identifier) {
                    if let s = v as? String { morceaux.append(s) }
                    else if let d = v as? Data, let s = String(data: d, encoding: .utf8) { morceaux.append(s) }
                }
            }
        }
        // sans doublon (Instagram donne souvent le lien deux fois : texte + pièce jointe)
        var vus = Set<String>(), propre: [String] = []
        for m in morceaux {
            let t = m.trimmingCharacters(in: .whitespacesAndNewlines)
            if t.isEmpty || vus.contains(t) || propre.contains(where: { $0.contains(t) }) { continue }
            vus.insert(t); propre.append(t)
        }
        return String(propre.joined(separator: "\n").prefix(6000))
    }

    // Sans la page (ancien build, page qui ne s'ouvre pas) : on garde le lien, comme avant.
    @objc private func garderSeulement() {
        bEnregistrer.isHidden = true
        termine(garder(texte) != nil ? "Adresse gardée" : nil)
    }

    // Fermer : la page dit quoi garder, la lecture en cours (« job:{…} ») ou le lien non ajouté (« fiche:{…} »).
    @objc private func fermer() {
        guard let w = web, !fini else { fin(); return }
        fini = true
        var parti = false
        let partir = { [weak self] in if !parti { parti = true; self?.fin() } }
        w.evaluateJavaScript("window.gfFenetreEtat ? window.gfFenetreEtat() : ''") { [weak self] r, _ in
            if let s = r as? String, s.utf8.count < 100_000, s.hasPrefix("job:") || s.hasPrefix("fiche:") { _ = self?.garder(s) }
            partir()
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) { partir() }
    }

    private func fin() {
        web?.configuration.userContentController.removeScriptMessageHandler(forName: "cozy")
        extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
    }
}

// Le contrôleur de contenu garde son destinataire : on passe par un relais faible pour ne pas retenir la fenêtre.
private final class Relais: NSObject, WKScriptMessageHandler {
    weak var cible: WKScriptMessageHandler?
    init(_ c: WKScriptMessageHandler) { cible = c }
    func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage) { cible?.userContentController(u, didReceive: m) }
}

// Sert les fichiers de l'appli copiés dans l'extension, à l'adresse capacitor://localhost/…
private final class Fichiers: NSObject, WKURLSchemeHandler {
    let racine: URL
    init(racine: URL) { self.racine = racine.standardizedFileURL }

    func webView(_ webView: WKWebView, start t: WKURLSchemeTask) {
        guard let u = t.request.url else { t.didFailWithError(URLError(.badURL)); return }
        var chemin = u.path
        if chemin.isEmpty || chemin == "/" { chemin = "/index.html" }
        let f = racine.appendingPathComponent(String(chemin.drop(while: { $0 == "/" }))).standardizedFileURL
        guard f.path.hasPrefix(racine.path + "/"), let d = try? Data(contentsOf: f) else {
            let r = HTTPURLResponse(url: u, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": "text/plain"])!
            t.didReceive(r); t.didReceive(Data()); t.didFinish()
            return
        }
        let r = HTTPURLResponse(url: u, statusCode: 200, httpVersion: "HTTP/1.1",
                                headerFields: ["Content-Type": Fichiers.type(f.pathExtension), "Content-Length": String(d.count), "Cache-Control": "no-cache"])!
        t.didReceive(r)
        t.didReceive(d)
        t.didFinish()
    }
    func webView(_ webView: WKWebView, stop t: WKURLSchemeTask) {}

    static func type(_ ext: String) -> String {
        switch ext.lowercased() {
        case "html": return "text/html; charset=utf-8"
        case "js", "mjs": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json", "webmanifest": return "application/json; charset=utf-8"
        case "svg": return "image/svg+xml"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "webp": return "image/webp"
        case "woff2": return "font/woff2"
        case "woff": return "font/woff"
        default: return "application/octet-stream"
        }
    }
}
