//! Strony: CapturesPage RemotePage LabelsPage BackupsPage

mod backups;
mod captures;
mod labels;
mod remote;

pub use backups::BackupsPage;
pub use captures::CapturesPage;
pub use labels::LabelsPage;
pub use remote::RemotePage;
