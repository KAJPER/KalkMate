//! Blog (SEO): lista wpisów i edytor Markdown z podglądem oraz listą kontrolną SEO.
//! API: /api/admin/blog (GET/POST), /api/admin/blog/{id} (GET/PUT/DELETE).
//! Wpisy pokazuje strona publiczna /blog (website/src/app/blog); poradnik pisania:
//! website/docs/blog-seo.md.

mod preview;
mod seo;
mod text;

use kalkmate_core::egui::{self, Align, Layout, RichText};
use kalkmate_core::serde::Deserialize;
use kalkmate_core::serde_json::{json, Value};
use kalkmate_core::theme::{self, pal};
use kalkmate_core::{desktop, enc, fmt, icons, ui, Action, Ctx, Page, Remote, Route, Tone};

const TAG_SUGGESTIONS: [&str; 7] = ["matura", "matematyka", "fizyka", "chemia", "biologia", "plan nauki", "AI w nauce"];
const DEFAULT_AUTHOR: &str = "Zespół KalkMate";
const FAQ_SNIPPET: &str = "\n## Najczęstsze pytania\n\n### Pytanie pierwsze?\n\nKrótka odpowiedź w 2–4 zdaniach.\n\n### Pytanie drugie?\n\nKrótka odpowiedź w 2–4 zdaniach.\n";
const TABLE_SNIPPET: &str = "\n| Temat | Czas | Uwagi |\n|---|---|---|\n| Pierwszy | 2 dni | — |\n| Drugi | 3 dni | — |\n";
const PRODUCT_LINK: &str = "/#kup-teraz";

// --- dane --------------------------------------------------------------------------------------

#[derive(Debug, Clone, Deserialize)]
#[serde(crate = "kalkmate_core::serde")]
struct PostItem {
    id: String,
    slug: String,
    title: String,
    #[serde(default)]
    status: String,
    #[serde(rename = "publishedAt", default)]
    published_at: Option<String>,
    #[serde(rename = "updatedAt", default)]
    updated_at: String,
    #[serde(default)]
    tags: Vec<String>,
    #[serde(rename = "wordCount", default)]
    word_count: i64,
}

#[derive(Debug, Deserialize)]
#[serde(crate = "kalkmate_core::serde")]
struct ListResp {
    #[serde(default)]
    posts: Vec<PostItem>,
}

fn now_iso() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

impl PostItem {
    fn scheduled(&self) -> bool {
        self.status == "published" && self.published_at.as_deref().is_some_and(|d| d > now_iso().as_str())
    }
}

#[derive(Clone, Default)]
struct Draft {
    id: Option<String>,
    title: String,
    slug: String,
    slug_touched: bool,
    description: String,
    tags: String,
    cover_image: String,
    cover_alt: String,
    content: String,
    status: String,
    published_at: Option<String>,
    updated_at: Option<String>,
    author: String,
    canonical: String,
}

impl Draft {
    fn new() -> Self {
        Self { status: "draft".into(), author: DEFAULT_AUTHOR.into(), ..Default::default() }
    }

    fn from_value(v: &Value) -> Self {
        let s = |k: &str| v[k].as_str().unwrap_or_default().to_string();
        let opt = |k: &str| v[k].as_str().map(str::to_string);
        Self {
            id: opt("id"),
            title: s("title"),
            slug: s("slug"),
            slug_touched: true,
            description: s("description"),
            tags: v["tags"].as_array().map(|a| a.iter().filter_map(|t| t.as_str()).collect::<Vec<_>>().join(", ")).unwrap_or_default(),
            cover_image: s("coverImage"),
            cover_alt: s("coverAlt"),
            content: s("content"),
            status: if v["status"].as_str() == Some("published") { "published".into() } else { "draft".into() },
            published_at: opt("publishedAt"),
            updated_at: opt("updatedAt"),
            author: if s("author").is_empty() { DEFAULT_AUTHOR.into() } else { s("author") },
            canonical: s("canonical"),
        }
    }

    fn tags_vec(&self) -> Vec<String> {
        self.tags.split(',').map(|t| t.trim().to_string()).filter(|t| !t.is_empty()).collect()
    }

    fn to_body(&self, status: &str) -> Value {
        let mut b = json!({
            "title": self.title,
            "description": self.description,
            "content": self.content,
            "coverImage": self.cover_image,
            "coverAlt": self.cover_alt,
            "tags": self.tags_vec(),
            "status": status,
            "author": self.author,
            "canonical": self.canonical,
        });
        // Nowy wpis z automatycznym slugiem: pomijamy — serwer sam dopisze -2, -3 przy kolizji.
        if self.id.is_some() || self.slug_touched {
            b["slug"] = json!(self.slug);
        }
        b
    }

    fn is_scheduled(&self) -> bool {
        self.status == "published" && self.published_at.as_deref().is_some_and(|d| d > now_iso().as_str())
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Default)]
enum Filter {
    #[default]
    All,
    Drafts,
    Published,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Tab {
    Edit,
    Preview,
}

// --- strona ------------------------------------------------------------------------------------

#[derive(Default)]
pub struct BlogPage {
    list: Remote<Vec<PostItem>>,
    search: String,
    filter: Filter,
    editor: Option<Editor>,
    open: Action<Value>,
    delete: Action<Value>,
    confirm: ui::Confirm,
}

impl Page for BlogPage {
    fn on_enter(&mut self, _route: &Route) {
        self.list.invalidate();
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        if self.list.needs_load() {
            let api = cx.api.clone();
            self.list.request(ui.ctx(), move || Ok(api.get::<ListResp>("/api/admin/blog")?.posts));
        }
        if let Some(res) = self.open.poll() {
            match res {
                Ok(v) => self.editor = Some(Editor::new(Draft::from_value(&v["post"]))),
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }
        if let Some(res) = self.delete.poll() {
            match res {
                Ok(_) => {
                    cx.toasts.success("Wpis usunięty");
                    self.editor = None;
                    self.list.invalidate();
                }
                Err(e) => cx.toasts.error(e.to_string()),
            }
        }
        if self.confirm.show(ui.ctx()) == Some(true) {
            let tag = self.confirm.tag.clone();
            if tag == "leave" {
                self.editor = None;
                self.list.invalidate();
            } else if let Some(id) = tag.strip_prefix("delete:") {
                let (api, id) = (cx.api.clone(), id.to_string());
                self.delete.start(ui.ctx(), move || api.delete(&format!("/api/admin/blog/{}", enc(&id))));
            }
        }

        if let Some(ed) = &mut self.editor {
            let out = ed.ui(ui, cx, &mut self.confirm);
            if out.close {
                self.editor = None;
                self.list.invalidate();
            }
            if out.saved {
                self.list.invalidate();
            }
            return;
        }
        self.list_ui(ui, cx);
    }
}

impl BlogPage {
    fn list_ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        let p = pal(ui);
        let loading = self.list.is_loading();
        let opening = self.open.is_running();
        let posts: Vec<PostItem> = self.list.data().cloned().unwrap_or_default();
        let published = posts.iter().filter(|x| x.status == "published").count();
        let subtitle = if posts.is_empty() { "Wpisy SEO na stronie kalkmate.pl/blog".to_string() } else { format!("{} wpisów · {published} opublikowanych · {} szkiców", posts.len(), posts.len() - published) };
        let base = cx.api.base_url().trim_end_matches('/').to_string();

        ui::page(ui, |ui| {
            ui::page_header(ui, "Blog", &subtitle, |ui| {
                if ui::button_primary(ui, icons::PLUS, "Nowy wpis").clicked() {
                    self.editor = Some(Editor::new(Draft::new()));
                }
                if ui::icon_button(ui, icons::ARROW_CLOCKWISE, "Odśwież").clicked() {
                    self.list.invalidate();
                }
                if ui::icon_button(ui, icons::ARROW_SQUARE_OUT, "Otwórz blog w przeglądarce").clicked() {
                    desktop::open_url(&format!("{base}/blog"));
                }
            });

            if let Some(err) = self.list.error().map(str::to_string)
                && ui::error_retry(ui, &err)
            {
                self.list.invalidate();
            }

            ui.horizontal(|ui| {
                ui::search(ui, &mut self.search, "Szukaj po tytule lub adresie…", 300.0);
                ui::tabs(ui, &mut self.filter, &[(Filter::All, "Wszystkie"), (Filter::Drafts, "Szkice"), (Filter::Published, "Opublikowane")]);
                if loading || opening {
                    ui.add(egui::Spinner::new().size(14.0));
                }
            });

            let q = self.search.trim().to_lowercase();
            let rows: Vec<&PostItem> = posts
                .iter()
                .filter(|x| match self.filter {
                    Filter::All => true,
                    Filter::Drafts => x.status != "published",
                    Filter::Published => x.status == "published",
                })
                .filter(|x| q.is_empty() || x.title.to_lowercase().contains(&q) || x.slug.contains(&q))
                .collect();

            ui::card(ui, |ui| {
                if rows.is_empty() {
                    if posts.is_empty() && !loading {
                        ui::empty(ui, icons::NEWSPAPER, "Brak wpisów", "Kliknij „Nowy wpis”, żeby napisać pierwszy artykuł.");
                    } else if !loading {
                        ui::empty(ui, icons::MAGNIFYING_GLASS, "Brak wyników", "Zmień filtr lub frazę wyszukiwania.");
                    }
                    return;
                }
                let mut open_id = None;
                let mut del: Option<(String, String)> = None;
                ui::table(ui, "blog_posts")
                    .column(kalkmate_core::egui_extras::Column::remainder().at_least(280.0).clip(true))
                    .column(kalkmate_core::egui_extras::Column::exact(130.0))
                    .column(kalkmate_core::egui_extras::Column::exact(110.0))
                    .column(kalkmate_core::egui_extras::Column::exact(70.0))
                    .column(kalkmate_core::egui_extras::Column::exact(170.0).clip(true))
                    .column(kalkmate_core::egui_extras::Column::exact(100.0))
                    .header(ui::HEADER_HEIGHT, |mut h| {
                        h.col(|ui| ui::th(ui, "Tytuł"));
                        h.col(|ui| ui::th(ui, "Status"));
                        h.col(|ui| ui::th(ui, "Data"));
                        h.col(|ui| ui::th(ui, "Słowa"));
                        h.col(|ui| ui::th(ui, "Tagi"));
                        h.col(|_| {});
                    })
                    .body(|body| {
                        body.rows(ui::ROW_HEIGHT, rows.len(), |mut row| {
                            let post = rows[row.index()];
                            row.col(|ui| {
                                ui.vertical(|ui| {
                                    ui.spacing_mut().item_spacing.y = 0.0;
                                    let r = ui.add(egui::Label::new(RichText::new(&post.title).color(p.text).family(theme::medium())).truncate().sense(egui::Sense::click()));
                                    if r.on_hover_cursor(egui::CursorIcon::PointingHand).clicked() {
                                        open_id = Some(post.id.clone());
                                    }
                                    ui.label(theme::small(format!("/blog/{}", post.slug)).monospace().color(p.text_faint));
                                });
                            });
                            row.col(|ui| {
                                let (text, tone) = if post.scheduled() {
                                    ("Zaplanowany", Tone::Info)
                                } else if post.status == "published" {
                                    ("Opublikowany", Tone::Success)
                                } else {
                                    ("Szkic", Tone::Neutral)
                                };
                                ui::badge(ui, text, tone);
                            });
                            row.col(|ui| {
                                let d = post.published_at.as_deref().filter(|_| post.status == "published").unwrap_or(&post.updated_at);
                                ui.label(RichText::new(fmt::date(&Value::from(d))).color(p.text_muted));
                            });
                            row.col(|ui| {
                                ui.label(theme::mono(fmt::int(post.word_count)).color(p.text_muted));
                            });
                            row.col(|ui| {
                                ui.label(RichText::new(post.tags.join(", ")).color(p.text_muted));
                            });
                            row.col(|ui| {
                                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                                    if ui::icon_button(ui, icons::TRASH, "Usuń wpis").clicked() {
                                        del = Some((post.id.clone(), post.title.clone()));
                                    }
                                    if ui::icon_button(ui, icons::PENCIL_SIMPLE, "Edytuj").clicked() {
                                        open_id = Some(post.id.clone());
                                    }
                                });
                            });
                        });
                    });
                if let Some(id) = open_id.filter(|_| !self.open.is_running()) {
                    let api = cx.api.clone();
                    self.open.start(ui.ctx(), move || api.get(&format!("/api/admin/blog/{}", enc(&id))));
                }
                if let Some((id, title)) = del {
                    self.confirm.open("Usunąć wpis?", &format!("„{title}” zostanie usunięty na stałe razem z treścią. Tej operacji nie można cofnąć."), "Usuń wpis", true, format!("delete:{id}"));
                }
            });
        });
    }
}

// --- edytor ------------------------------------------------------------------------------------

#[derive(Default)]
struct EditorOut {
    close: bool,
    saved: bool,
}

struct Editor {
    d: Draft,
    tab: Tab,
    save: Action<Value>,
    last_action: &'static str,
    dirty: bool,
    sel: (usize, usize),
    keyword: String,
    seo: Vec<seo::Check>,
    seo_stale: bool,
    words: usize,
    err: Option<String>,
    text_id: egui::Id,
}

impl Editor {
    fn new(d: Draft) -> Self {
        Self {
            d,
            tab: Tab::Edit,
            save: Action::default(),
            last_action: "save",
            dirty: false,
            sel: (0, 0),
            keyword: String::new(),
            seo: Vec::new(),
            seo_stale: true,
            words: 0,
            err: None,
            text_id: egui::Id::unique("blog_content_edit"),
        }
    }

    fn touch(&mut self) {
        self.dirty = true;
        self.seo_stale = true;
    }

    fn start_save(&mut self, ctx: &egui::Context, cx: &Ctx, status: &'static str, action: &'static str) {
        if self.d.title.trim().is_empty() {
            self.err = Some("Wpisz tytuł wpisu.".into());
            return;
        }
        self.err = None;
        self.last_action = action;
        let body = self.d.to_body(status);
        let api = cx.api.clone();
        match self.d.id.clone() {
            Some(id) => self.save.start(ctx, move || api.put(&format!("/api/admin/blog/{}", enc(&id)), &body)),
            None => self.save.start(ctx, move || api.post("/api/admin/blog", &body)),
        }
    }

    fn poll_save(&mut self, cx: &mut Ctx) -> bool {
        let Some(res) = self.save.poll() else { return false };
        match res {
            Ok(v) => {
                let srv = Draft::from_value(&v["post"]);
                self.d.id = srv.id;
                self.d.slug = srv.slug;
                self.d.slug_touched = true;
                self.d.status = srv.status;
                self.d.published_at = srv.published_at;
                self.d.updated_at = srv.updated_at;
                self.dirty = false;
                cx.toasts.success(match self.last_action {
                    "publish" if self.d.is_scheduled() => "Wpis zaplanowany do publikacji",
                    "publish" => "Wpis opublikowany",
                    "unpublish" => "Wpis wrócił do szkiców",
                    _ => "Zapisano",
                });
                true
            }
            Err(e) => {
                self.err = Some(e.to_string());
                cx.toasts.error(e.to_string());
                false
            }
        }
    }

    /// Zastosuj edycję paska narzędzi: nowy tekst + zaznaczenie w polu.
    fn apply(&mut self, ctx: &egui::Context, e: text::Edit) {
        self.d.content = e.text;
        self.sel = e.sel;
        let mut state = egui::text_edit::TextEditState::load(ctx, self.text_id).unwrap_or_default();
        state.cursor.set_char_range(Some(egui::text::CCursorRange::two(egui::text::CCursor::new(e.sel.0), egui::text::CCursor::new(e.sel.1))));
        state.store(ctx, self.text_id);
        ctx.memory_mut(|m| m.request_focus(self.text_id));
        self.touch();
    }

    fn recompute(&mut self) {
        self.words = text::word_count(&self.d.content);
        self.seo = seo::run(&seo::SeoInput {
            keyword: &self.keyword,
            title: &self.d.title,
            description: &self.d.description,
            content: &self.d.content,
            cover_image: &self.d.cover_image,
            cover_alt: &self.d.cover_alt,
        });
        self.seo_stale = false;
    }

    fn ui(&mut self, ui: &mut egui::Ui, cx: &mut Ctx, confirm: &mut ui::Confirm) -> EditorOut {
        let mut out = EditorOut::default();
        if self.poll_save(cx) {
            out.saved = true;
        }
        if self.seo_stale {
            self.recompute();
        }
        let saving = self.save.is_running();
        // Ctrl+S
        if ui.input_mut(|i| i.consume_key(egui::Modifiers::COMMAND, egui::Key::S)) && !saving {
            let status = if self.d.status == "published" { "published" } else { "draft" };
            self.start_save(ui.ctx(), cx, status, "save");
        }

        let base = cx.api.base_url().trim_end_matches('/').to_string();
        let title = if self.d.id.is_some() { "Edycja wpisu" } else { "Nowy wpis" };
        let subtitle = format!("/blog/{}{}", if self.d.slug.is_empty() { "…" } else { &self.d.slug }, if self.dirty { " · niezapisane zmiany" } else { "" });

        ui::page(ui, |ui| {
            ui::page_header(ui, title, &subtitle, |ui| {
                let published = self.d.status == "published";
                if published {
                    if ui.add_enabled_ui(!saving, |ui| ui::button(ui, icons::EYE_SLASH, "Cofnij publikację")).inner.clicked() {
                        self.start_save(ui.ctx(), cx, "draft", "unpublish");
                    }
                } else if ui.add_enabled_ui(!saving, |ui| ui::button_primary(ui, icons::GLOBE, "Publikuj")).inner.clicked() {
                    self.start_save(ui.ctx(), cx, "published", "publish");
                }
                if ui.add_enabled_ui(!saving, |ui| ui::button(ui, icons::FLOPPY_DISK, if saving { "Zapisuję…" } else { "Zapisz" })).inner.on_hover_text("Ctrl+S").clicked() {
                    let status = if published { "published" } else { "draft" };
                    self.start_save(ui.ctx(), cx, status, "save");
                }
                let can_open = self.d.id.is_some() && published;
                if ui
                    .add_enabled_ui(can_open, |ui| ui::button(ui, icons::ARROW_SQUARE_OUT, "Otwórz na stronie"))
                    .inner
                    .on_disabled_hover_text("Dostępne po opublikowaniu wpisu")
                    .clicked()
                {
                    desktop::open_url(&format!("{base}/blog/{}", self.d.slug));
                }
                if let Some(id) = self.d.id.clone()
                    && ui::button_danger(ui, icons::TRASH, "Usuń").clicked()
                {
                    confirm.open("Usunąć wpis?", &format!("„{}” zostanie usunięty na stałe. Tej operacji nie można cofnąć.", self.d.title), "Usuń wpis", true, format!("delete:{id}"));
                }
                if ui::button(ui, icons::ARROW_LEFT, "Lista").clicked() {
                    if self.dirty {
                        confirm.open("Porzucić zmiany?", "Masz niezapisane zmiany w tym wpisie. Po wyjściu zostaną utracone.", "Porzuć zmiany", true, "leave");
                    } else {
                        out.close = true;
                    }
                }
            });

            if let Some(err) = self.err.clone() {
                ui::callout(ui, Tone::Danger, &err);
            }
            if self.d.is_scheduled() {
                ui::callout(ui, Tone::Info, &format!("Wpis jest zaplanowany — pojawi się na stronie {}.", fmt::datetime(&Value::from(self.d.published_at.clone().unwrap_or_default()))));
            }

            let wide = ui.available_width() >= 1000.0;
            if wide {
                let side_w = 340.0;
                let gap = 16.0;
                let main_w = ui.available_width() - side_w - gap;
                ui.horizontal_top(|ui| {
                    ui.spacing_mut().item_spacing.x = gap;
                    ui.allocate_ui_with_layout(egui::vec2(main_w, 0.0), Layout::top_down(Align::LEFT), |ui| {
                        ui.set_width(main_w);
                        ui.spacing_mut().item_spacing.y = 16.0;
                        self.main_col(ui);
                    });
                    ui.allocate_ui_with_layout(egui::vec2(side_w, 0.0), Layout::top_down(Align::LEFT), |ui| {
                        ui.set_width(side_w);
                        ui.spacing_mut().item_spacing.y = 16.0;
                        self.side_col(ui, cx);
                    });
                });
            } else {
                self.main_col(ui);
                self.side_col(ui, cx);
            }
        });
        out
    }

    fn main_col(&mut self, ui: &mut egui::Ui) {
        let p = pal(ui);
        ui::card(ui, |ui| {
            ui.spacing_mut().item_spacing.y = 12.0;
            ui::field(ui, "Tytuł (H1)", |ui| {
                let r = ui.add(egui::TextEdit::singleline(&mut self.d.title).font(egui::FontId::new(20.0, theme::semibold())).hint_text("Jak zdać maturę z matematyki — plan na 8 tygodni").desired_width(f32::INFINITY).margin(egui::Margin::symmetric(10, 8)));
                if r.changed() {
                    if !self.d.slug_touched {
                        self.d.slug = text::slugify(&self.d.title);
                    }
                    self.touch();
                }
                counter(ui, seo::len(&self.d.title), seo::TITLE_RANGE, "Tytuł");
            });
            ui::field(ui, "Adres (slug)", |ui| {
                ui.horizontal(|ui| {
                    ui.label(theme::mono("/blog/").color(p.text_faint));
                    let r = ui.add(egui::TextEdit::singleline(&mut self.d.slug).font(egui::TextStyle::Monospace).hint_text("jak-zdac-mature-z-matematyki").desired_width(f32::INFINITY));
                    if r.changed() {
                        self.d.slug_touched = true;
                        self.touch();
                    }
                });
                ui.horizontal(|ui| {
                    if ui::button_ghost(ui, icons::ARROW_CLOCKWISE, "Z tytułu").on_hover_text("Wygeneruj adres z tytułu (bez polskich znaków)").clicked() {
                        self.d.slug = text::slugify(&self.d.title);
                        self.d.slug_touched = self.d.id.is_some();
                        self.touch();
                    }
                    if self.d.status == "published" {
                        ui::faint(ui, "Zmiana adresu opublikowanego wpisu zrywa stary link.");
                    }
                });
            });
            ui::field(ui, "Opis meta (snippet w Google)", |ui| {
                let r = ui.add(egui::TextEdit::multiline(&mut self.d.description).desired_rows(3).hint_text("Konkretny plan nauki do matury z matematyki: tydzień po tygodniu…").desired_width(f32::INFINITY));
                if r.changed() {
                    self.touch();
                }
                counter(ui, seo::len(&self.d.description), seo::DESC_RANGE, "Opis");
            });
        });

        ui::card(ui, |ui| {
            ui.horizontal_wrapped(|ui| {
                ui.spacing_mut().item_spacing.x = 4.0;
                let mut tab = self.tab;
                ui::tabs(ui, &mut tab, &[(Tab::Edit, "Markdown"), (Tab::Preview, "Podgląd")]);
                self.tab = tab;
                ui.add_space(8.0);
                if self.tab == Tab::Edit {
                    self.toolbar(ui);
                }
            });
            ui.add_space(8.0);
            match self.tab {
                Tab::Edit => {
                    let out = egui::TextEdit::multiline(&mut self.d.content)
                        .id(self.text_id)
                        .hint_text("Pierwszy akapit: odpowiedz na pytanie od razu i użyj frazy głównej.\n\n## Pierwszy nagłówek\n\nTreść…")
                        .desired_rows(26)
                        .desired_width(f32::INFINITY)
                        .lock_focus(true)
                        .show(ui);
                    if out.response.changed() {
                        self.touch();
                    }
                    if let Some(r) = out.cursor_range {
                        self.sel = (r.primary.index.0, r.secondary.index.0);
                    }
                    ui::faint(ui, format!("{} słów · {} znaków · ok. {} min czytania · wzory: $x^2$ lub $$…$$ · Ctrl+S zapisuje", self.words, self.d.content.chars().count(), (self.words / 200).max(1)));
                }
                Tab::Preview => {
                    if self.d.content.trim().is_empty() {
                        ui::empty(ui, icons::EYE, "Nic do pokazania", "Napisz coś w zakładce Markdown.");
                    } else {
                        ui.label(theme::h1(&self.d.title).color(p.text));
                        ui.add_space(4.0);
                        preview::show(ui, &self.d.content);
                    }
                }
            }
        });
    }

    fn toolbar(&mut self, ui: &mut egui::Ui) {
        let ctx = ui.ctx().clone();
        let (s, c) = (self.sel, self.d.content.clone());
        let mut edit: Option<text::Edit> = None;
        if ui::icon_button(ui, icons::TEXT_H_TWO, "Nagłówek H2 (główna sekcja)").clicked() {
            edit = Some(text::heading(&c, s, 2));
        }
        if ui::icon_button(ui, icons::TEXT_H_THREE, "Nagłówek H3 (podsekcja)").clicked() {
            edit = Some(text::heading(&c, s, 3));
        }
        if ui::icon_button(ui, icons::TEXT_B, "Pogrubienie").clicked() {
            edit = Some(text::wrap(&c, s, "**", "**", "pogrubienie"));
        }
        if ui::icon_button(ui, icons::TEXT_ITALIC, "Kursywa").clicked() {
            edit = Some(text::wrap(&c, s, "*", "*", "kursywa"));
        }
        if ui::icon_button(ui, icons::LINK_SIMPLE, "Link").clicked() {
            edit = Some(text::wrap(&c, s, "[", "](https://)", "tekst linku"));
        }
        if ui::icon_button(ui, icons::LIST_BULLETS, "Lista punktowana").clicked() {
            edit = Some(text::bullets(&c, s));
        }
        if ui::icon_button(ui, icons::LIST_NUMBERS, "Lista numerowana").clicked() {
            edit = Some(text::numbered(&c, s));
        }
        if ui::icon_button(ui, icons::QUOTES, "Cytat").clicked() {
            edit = Some(text::quote(&c, s));
        }
        if ui::icon_button(ui, icons::IMAGE, "Obraz (z opisem alt)").clicked() {
            edit = Some(text::wrap(&c, s, "![", "](https://)", "opis obrazu"));
        }
        if ui::icon_button(ui, icons::TABLE, "Tabela").clicked() {
            edit = Some(text::insert(&c, s, TABLE_SNIPPET));
        }
        if ui::icon_button(ui, icons::FUNCTION, "Wzór ($…$)").clicked() {
            edit = Some(text::wrap(&c, s, "$", "$", "x^2"));
        }
        if ui::button_ghost(ui, icons::LINK_SIMPLE, "Link do produktu").on_hover_text("Wstawia link do sekcji zakupu KalkMate (wymagany do SEO)").clicked() {
            edit = Some(text::wrap(&c, s, "[", &format!("]({PRODUCT_LINK})"), "kalkulator AI do nauki do matury"));
        }
        if ui::button_ghost(ui, icons::PLUS, "FAQ").on_hover_text("Wstawia szkielet sekcji FAQ").clicked() {
            edit = Some(text::insert(&c, (c.chars().count(), c.chars().count()), FAQ_SNIPPET));
        }
        if let Some(e) = edit {
            self.apply(&ctx, e);
        }
    }

    fn side_col(&mut self, ui: &mut egui::Ui, cx: &mut Ctx) {
        let p = pal(ui);
        ui::section(ui, "Publikacja", |_| {}, |ui| {
            ui.horizontal(|ui| {
                let (t, tone) = if self.d.is_scheduled() {
                    ("Zaplanowany", Tone::Info)
                } else if self.d.status == "published" {
                    ("Opublikowany", Tone::Success)
                } else {
                    ("Szkic", Tone::Neutral)
                };
                ui::badge(ui, t, tone);
                if let Some(d) = &self.d.published_at {
                    ui::faint(ui, format!("od {}", fmt::datetime(&Value::from(d.clone()))));
                }
            });
            if let Some(u) = &self.d.updated_at {
                ui::faint(ui, format!("Ostatnia zmiana: {}", fmt::datetime(&Value::from(u.clone()))));
            }
            ui::field(ui, "Autor (E-E-A-T: podpisuj prawdziwym autorem)", |ui| {
                if ui.add(egui::TextEdit::singleline(&mut self.d.author).desired_width(f32::INFINITY)).changed() {
                    self.touch();
                }
            });
            ui::field(ui, "Canonical (opcjonalnie)", |ui| {
                if ui.add(egui::TextEdit::singleline(&mut self.d.canonical).hint_text("https://… — tylko gdy treść jest gdzie indziej").desired_width(f32::INFINITY)).changed() {
                    self.touch();
                }
            });
        });

        ui::section(ui, "Tagi", |_| {}, |ui| {
            if ui.add(egui::TextEdit::singleline(&mut self.d.tags).hint_text("matura, matematyka, plan nauki").desired_width(f32::INFINITY)).changed() {
                self.touch();
            }
            ui.horizontal_wrapped(|ui| {
                let current = self.d.tags_vec();
                for s in TAG_SUGGESTIONS {
                    let on = current.iter().any(|t| t.eq_ignore_ascii_case(s));
                    let (fg, bg) = if on { Tone::Accent.colors(p) } else { Tone::Neutral.colors(p) };
                    let b = egui::Button::new(RichText::new(s).color(fg)).fill(bg).stroke(egui::Stroke::NONE).corner_radius(255).min_size(egui::vec2(0.0, 22.0));
                    if ui.add(b).on_hover_cursor(egui::CursorIcon::PointingHand).clicked() {
                        let mut v = current.clone();
                        if on {
                            v.retain(|t| !t.eq_ignore_ascii_case(s));
                        } else {
                            v.push(s.to_string());
                        }
                        self.d.tags = v.join(", ");
                        self.touch();
                    }
                }
            });
            ui::faint(ui, "Tagi łączą wpisy w „Czytaj dalej” — trzymaj spójne nazwy.");
        });

        ui::section(ui, "Okładka", |_| {}, |ui| {
            ui::field(ui, "Adres obrazu (1200×630)", |ui| {
                if ui.add(egui::TextEdit::singleline(&mut self.d.cover_image).hint_text("https://… albo /galeria/okladka.jpg").desired_width(f32::INFINITY)).changed() {
                    self.touch();
                }
            });
            ui::field(ui, "Opis alternatywny (alt)", |ui| {
                if ui.add(egui::TextEdit::singleline(&mut self.d.cover_alt).hint_text("Co widać na obrazku").desired_width(f32::INFINITY)).changed() {
                    self.touch();
                }
            });
            let url = self.d.cover_image.trim();
            if url.starts_with("https://") || (url.starts_with('/') && !url.starts_with("//")) {
                let full = if url.starts_with('/') { format!("{}{url}", cx.api.base_url().trim_end_matches('/')) } else { url.to_string() };
                ui.add(egui::Image::from_uri(full).max_height(120.0).corner_radius(6));
            }
            ui::faint(ui, "Wgrywania plików serwer jeszcze nie obsługuje — wklej adres (np. obraz z /public).");
        });

        ui::section(ui, "Lista kontrolna SEO", |ui| {
            let ok = self.seo.iter().filter(|c| c.level == seo::Level::Ok).count();
            let tone = if ok == self.seo.len() { Tone::Success } else if ok * 2 >= self.seo.len() { Tone::Warning } else { Tone::Danger };
            ui::badge(ui, &format!("{ok}/{}", self.seo.len()), tone);
        }, |ui| {
            ui::field(ui, "Fraza kluczowa (nie jest zapisywana)", |ui| {
                if ui.add(egui::TextEdit::singleline(&mut self.keyword).hint_text("np. jak zdać maturę z matematyki").desired_width(f32::INFINITY)).changed() {
                    self.seo_stale = true;
                }
            });
            ui.add_space(4.0);
            for c in &self.seo {
                let (icon, tone) = match c.level {
                    seo::Level::Ok => (icons::CHECK_CIRCLE, Tone::Success),
                    seo::Level::Warn => (icons::WARNING_CIRCLE, Tone::Warning),
                    seo::Level::Bad => (icons::X_CIRCLE, Tone::Danger),
                };
                let (fg, _) = tone.colors(p);
                ui.horizontal_top(|ui| {
                    ui.label(RichText::new(icon).color(fg));
                    ui.vertical(|ui| {
                        ui.spacing_mut().item_spacing.y = 0.0;
                        ui.label(RichText::new(&c.label).color(p.text));
                        if !c.hint.is_empty() {
                            ui.label(theme::small(&c.hint).color(p.text_faint));
                        }
                    });
                });
            }
        });
    }
}

/// Licznik znaków z oceną względem zakresu (np. tytuł 50–60).
fn counter(ui: &mut egui::Ui, n: usize, range: (usize, usize), what: &str) {
    let (tone, hint) = if n == 0 {
        (Tone::Neutral, "pusty".to_string())
    } else if n < range.0 {
        (Tone::Warning, format!("za krótki — cel {}–{}", range.0, range.1))
    } else if n > range.1 {
        (Tone::Warning, format!("za długi — cel {}–{}", range.0, range.1))
    } else {
        (Tone::Success, format!("dobrze — cel {}–{}", range.0, range.1))
    };
    ui.horizontal(|ui| {
        ui::badge(ui, &format!("{n} zn."), tone);
        ui::faint(ui, format!("{what}: {hint}"));
    });
}
