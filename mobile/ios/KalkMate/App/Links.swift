import Foundation

enum Links {
    private static let base = Bundle.main.preferredLocalizations.first == "pl" ? "https://kalkmate.pl" : "https://kalkmate.pl/en"
    static let privacy = URL(string: base + "/polityka-prywatnosci")!
    static let help = URL(string: base + "/pomoc")!
    static let supportMail = "kontakt@kalkmate.pl"
    static let support = URL(string: "mailto:" + supportMail)!
}
