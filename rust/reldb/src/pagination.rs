//! 分页元数据不包含驱动返回的行，调用方直接复用原行对象。
#![allow(non_snake_case)]

/// 分页输入，缺省值和上限均可单独覆盖。
#[derive(Clone, Copy, Default, Debug)]
pub struct PaginationOptions {
    /// 当前页，从 1 开始。
    pub page: Option<f64>,
    /// 当前页大小。
    pub pageSize: Option<f64>,
    /// 缺省起始页。
    pub defaultPage: Option<f64>,
    /// 缺省页大小。
    pub defaultPageSize: Option<f64>,
    /// 单页上限。
    pub maxPageSize: Option<f64>,
}

/// 分页查询的参数。
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct NormalizedPagination {
    /// 当前页。
    pub page: f64,
    /// 每页记录数。
    pub pageSize: f64,
    /// SQL 起始位置。
    pub offset: f64,
    /// SQL 返回数量。
    pub limit: f64,
}

/// 通过 reldb.pagination 使用。
pub struct Pagination;

impl Pagination {
    /// 与 Node 按相同顺序应用默认值、取整及上限。
    pub fn normalize(&self, options: PaginationOptions) -> NormalizedPagination {
        let page = options
            .page
            .filter(|p| *p >= 1.0)
            .map(f64::floor)
            .unwrap_or(options.defaultPage.unwrap_or(1.0));
        let pageSize = options
            .pageSize
            .filter(|p| *p >= 1.0)
            .map(|n| n.floor().min(options.maxPageSize.unwrap_or(200.0)))
            .unwrap_or(options.defaultPageSize.unwrap_or(20.0));
        NormalizedPagination {
            page,
            pageSize,
            offset: (page - 1.0) * pageSize,
            limit: pageSize,
        }
    }
}

/// 计数列按既有优先级取值。其他驱动结果使用首列。
pub const COUNT_FIELDS: [&str; 3] = ["total", "__total__", "cnt"];

/// 与应用分页响应同名的结果。
#[derive(Debug, PartialEq)]
pub struct PaginatedResult<T> {
    /// 当前页内容。
    pub items: Vec<T>,
    /// 所有命中记录的总数。
    pub total: u64,
    /// 当前页，从 1 开始。
    pub page: f64,
    /// 单页条数。
    pub pageSize: f64,
}

impl Pagination {
    /// 对可信 SQL 模板统一生成计数和翻页语句，参数单独绑定。
    pub fn queries(&self, sql: &str) -> [String; 2] {
        [
            format!("SELECT COUNT(*) as cnt FROM ({sql}) AS t"),
            format!("{sql} LIMIT ? OFFSET ?"),
        ]
    }

    /// 只移动行集合，不复制每一行。
    pub fn build<T>(
        &self,
        items: Vec<T>,
        total: u64,
        pagination: NormalizedPagination,
    ) -> PaginatedResult<T> {
        PaginatedResult {
            items,
            total,
            page: pagination.page,
            pageSize: pagination.pageSize,
        }
    }
}
