//! EAN-13: wzorzec modułów (jak `ean13Bits` w ProductLabel.tsx).

/// GTIN produktu KalkMate.
pub const PRODUCT_GTIN: &str = "5908202546201";

const L_CODE: [&str; 10] = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const G_CODE: [&str; 10] = ["0100111", "0110011", "0011011", "0100001", "0011101", "0111001", "0000101", "0010001", "0001001", "0010111"];
const R_CODE: [&str; 10] = ["1110010", "1100110", "1101100", "1000010", "1011100", "1001110", "1010000", "1000100", "1001000", "1110100"];
const PARITY: [&str; 10] = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

/// Czy 13 cyfr ma poprawną cyfrę kontrolną.
pub fn ean13_valid(digits: &str) -> bool {
    let d: Vec<u32> = digits.chars().filter_map(|c| c.to_digit(10)).collect();
    if d.len() != 13 || digits.chars().count() != 13 {
        return false;
    }
    let sum: u32 = d[..12].iter().enumerate().map(|(i, v)| if i % 2 == 0 { *v } else { v * 3 }).sum();
    (10 - sum % 10) % 10 == d[12]
}

/// 95 modułów (`true` = pręt): 101 + 6×(L/G) + 01010 + 6×R + 101.
/// Zwraca `None` dla niepoprawnego wejścia (nie 13 cyfr).
pub fn ean13_bits(digits: &str) -> Option<Vec<bool>> {
    let d: Vec<usize> = digits.chars().filter_map(|c| c.to_digit(10).map(|v| v as usize)).collect();
    if d.len() != 13 || digits.chars().count() != 13 {
        return None;
    }
    let mut bits = String::from("101");
    for (i, c) in d[1..7].iter().enumerate() {
        bits.push_str(if PARITY[d[0]].as_bytes()[i] == b'L' { L_CODE[*c] } else { G_CODE[*c] });
    }
    bits.push_str("01010");
    for c in &d[7..13] {
        bits.push_str(R_CODE[*c]);
    }
    bits.push_str("101");
    Some(bits.bytes().map(|b| b == b'1').collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gtin_check_digit_is_valid() {
        assert!(ean13_valid(PRODUCT_GTIN));
        assert!(!ean13_valid("5908202546202"));
        assert!(!ean13_valid("590820254620"));
    }

    #[test]
    fn bits_structure() {
        let bits = ean13_bits(PRODUCT_GTIN).unwrap();
        assert_eq!(bits.len(), 95);
        let s: String = bits.iter().map(|b| if *b { '1' } else { '0' }).collect();
        assert!(s.starts_with("101") && s.ends_with("101"));
        assert_eq!(&s[45..50], "01010");
        // pierwsza cyfra 5 => parzystość LGGLLG; cyfra 9 (L) => 0001011, cyfra 0 (G) => 0100111
        assert_eq!(&s[3..10], "0001011");
        assert_eq!(&s[10..17], "0100111");
    }

    #[test]
    fn bits_reject_bad_input() {
        assert!(ean13_bits("123").is_none());
        assert!(ean13_bits("59082025462a1").is_none());
    }
}
