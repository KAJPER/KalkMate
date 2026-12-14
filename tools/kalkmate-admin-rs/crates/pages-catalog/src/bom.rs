//! Magazyn — czysta logika BOM (lista części na 1 kalkulator): ile da się złożyć,
//! co jest wąskim gardłem, czego brakuje do celu. Bez UI i sieci (testowane).
//! Lustro `website/src/lib/inventory.ts` (computeBuildable / computeShortages).

/// Wymagana część: stan i ile sztuk idzie na 1 kalkulator.
#[derive(Clone, Debug, PartialEq)]
pub struct Line {
    pub id: String,
    pub name: String,
    pub count: i64,
    pub per_unit: i64,
}

impl Line {
    /// Na ile kalkulatorów wystarczy tej części.
    pub fn enough(&self) -> i64 {
        self.count.max(0) / self.per_unit.max(1)
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Buildable {
    /// Ile kalkulatorów da się złożyć (0, gdy brak wymaganych części).
    pub count: i64,
    /// Ile jest wymaganych części.
    pub required: usize,
    /// Części z najniższym „wystarczy na” (remis = kilka); pierwsza to główne wąskie gardło.
    pub limiting: Vec<Line>,
}

pub fn buildable(lines: &[Line]) -> Buildable {
    let Some(min) = lines.iter().map(Line::enough).min() else {
        return Buildable::default();
    };
    Buildable {
        count: min,
        required: lines.len(),
        limiting: lines.iter().filter(|l| l.enough() == min).cloned().collect(),
    }
}

/// Ile brakuje danej części, by złożyć łącznie `target` kalkulatorów.
#[derive(Clone, Debug, PartialEq)]
pub struct Shortage {
    pub name: String,
    pub need: i64,
    pub have: i64,
    pub missing: i64,
}

pub fn shortages(lines: &[Line], target: i64) -> Vec<Shortage> {
    let t = target.max(0);
    lines
        .iter()
        .filter_map(|l| {
            let need = t * l.per_unit.max(1);
            let missing = (need - l.count).max(0);
            (missing > 0).then(|| Shortage { name: l.name.clone(), need, have: l.count, missing })
        })
        .collect()
}

/// „1 kalkulator”, „2 kalkulatory”, „5 kalkulatorów”, „12 kalkulatorów”, „22 kalkulatory”.
pub fn kalkulatorow(n: i64) -> String {
    let form = match (n % 10, n % 100) {
        (1, _) if n == 1 => "kalkulator",
        (_, 12..=14) => "kalkulatorów",
        (2..=4, _) => "kalkulatory",
        _ => "kalkulatorów",
    };
    format!("{n} {form}")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn l(name: &str, count: i64, per_unit: i64) -> Line {
        Line { id: name.into(), name: name.into(), count, per_unit }
    }

    #[test]
    fn buildable_is_min_of_floor_division() {
        let b = buildable(&[l("bateria", 12, 1), l("kamera", 3, 1), l("śrubki", 17, 4)]);
        assert_eq!(b.count, 3);
        assert_eq!(b.limiting.len(), 1);
        assert_eq!(b.limiting[0].name, "kamera");
        assert_eq!(l("śrubki", 17, 4).enough(), 4);
    }

    #[test]
    fn empty_bom_builds_nothing_and_ties_are_kept() {
        assert_eq!(buildable(&[]), Buildable::default());
        let b = buildable(&[l("a", 0, 1), l("b", 0, 1), l("c", 9, 1)]);
        assert_eq!((b.count, b.limiting.len(), b.required), (0, 2, 3));
    }

    #[test]
    fn shortages_for_target() {
        let s = shortages(&[l("kamera", 13, 1), l("ekran", 17, 1), l("śrubki", 10, 2), l("bateria", 30, 1)], 20);
        let got: Vec<_> = s.iter().map(|x| (x.name.as_str(), x.missing)).collect();
        assert_eq!(got, vec![("kamera", 7), ("ekran", 3), ("śrubki", 30)]);
        assert!(shortages(&[l("a", 5, 1)], 5).is_empty());
        assert!(shortages(&[l("a", 5, 1)], -3).is_empty());
    }

    #[test]
    fn polish_plural() {
        let f: Vec<_> = [0, 1, 2, 4, 5, 11, 12, 14, 22, 25, 101, 112].iter().map(|n| kalkulatorow(*n)).collect();
        assert_eq!(
            f,
            [
                "0 kalkulatorów", "1 kalkulator", "2 kalkulatory", "4 kalkulatory", "5 kalkulatorów",
                "11 kalkulatorów", "12 kalkulatorów", "14 kalkulatorów", "22 kalkulatory", "25 kalkulatorów",
                "101 kalkulatorów", "112 kalkulatorów"
            ]
        );
    }
}
