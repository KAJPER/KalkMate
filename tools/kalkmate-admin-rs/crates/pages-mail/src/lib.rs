//! Strony: MailboxPage (Poczta), NewsletterPage i MailingPage (automatyczne maile + MCP).

mod editor;
mod mailbox;
mod mailing;
mod mailing_drafts;
mod mailing_mcp;
mod newsletter;
mod nl_html;
mod util;

pub use mailbox::MailboxPage;
pub use mailing::MailingPage;
pub use newsletter::NewsletterPage;
