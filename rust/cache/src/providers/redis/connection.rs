//! Redis 驱动的连接所有权。主连接与阻塞命令的短连接共用超时和认证来源。
use super::{Cache, CacheConfig, Error, HaiResult, RedisCache};
use redis::{Client, Connection, ConnectionLike};
use std::time::Duration;
#[cfg(feature = "topology")]
use {
    redis::{
        cluster::{ClusterClient, ClusterConnection},
        sentinel::SentinelClient,
    },
    std::sync::Mutex,
};

/// 传入已配置好鉴权、TLS、连接重试策略的原生客户端。
pub struct RedisConfig<C = Client> {
    /// 单机、集群或 Sentinel 驱动。
    pub client: C,
    /// 逻辑键前缀。
    pub keyPrefix: String,
    /// 读写超时。集群和 Sentinel 的发现超时由驱动构造参数决定。
    pub timeout: Duration,
}
impl<C> RedisConfig<C> {
    /// 默认前缀为空，超时五秒。
    pub fn new(client: C) -> Self {
        Self {
            client,
            keyPrefix: String::new(),
            timeout: Duration::from_secs(5),
        }
    }
}

/// 集群配置；多键原子操作仍要求键处于同一槽。
#[cfg(feature = "topology")]
pub type RedisClusterConfig = RedisConfig<ClusterClient>;
/// 通过 Sentinel 查找 Redis 服务。
#[cfg(feature = "topology")]
pub type RedisSentinelConfig = RedisConfig<SentinelClient>;

pub(super) enum Source {
    Single(Client),
    #[cfg(feature = "topology")]
    Cluster(Box<ClusterClient>),
    #[cfg(feature = "topology")]
    Sentinel(Box<Mutex<SentinelClient>>),
}
pub(super) type Config = RedisConfig<Source>;
pub(super) enum Driver {
    Single(Box<Connection>),
    #[cfg(feature = "topology")]
    Cluster(Box<ClusterConnection>),
}

impl Driver {
    pub(super) fn connection(&mut self) -> &mut dyn ConnectionLike {
        match self {
            Self::Single(db) => db.as_mut(),
            #[cfg(feature = "topology")]
            Self::Cluster(db) => db.as_mut(),
        }
    }
}

impl Config {
    pub(super) fn open(&self, extra: Duration) -> HaiResult<Driver> {
        let read = Some(self.timeout.saturating_add(extra));
        let write = Some(self.timeout);
        let db = match &self.client {
            Source::Single(client) => client.get_connection_with_timeout(self.timeout),
            #[cfg(feature = "topology")]
            Source::Sentinel(client) => client
                .lock()
                .map_err(|_| Error::CONNECTION_FAILED)?
                .get_connection(),
            #[cfg(feature = "topology")]
            Source::Cluster(client) => {
                let db = client
                    .get_connection()
                    .map_err(|_| Error::CONNECTION_FAILED)?;
                db.set_read_timeout(read)
                    .and_then(|_| db.set_write_timeout(write))
                    .map_err(|_| Error::CONNECTION_FAILED)?;
                return Ok(Driver::Cluster(Box::new(db)));
            }
        }
        .map_err(|_| Error::CONNECTION_FAILED)?;
        db.set_read_timeout(read)
            .and_then(|_| db.set_write_timeout(write))
            .map_err(|_| Error::CONNECTION_FAILED)?;
        Ok(Driver::Single(Box::new(db)))
    }
    pub(super) fn clustered(&self) -> bool {
        #[cfg(feature = "topology")]
        {
            matches!(self.client, Source::Cluster(_))
        }
        #[cfg(not(feature = "topology"))]
        {
            false
        }
    }
}

impl<C> RedisConfig<C> {
    fn connect_to(self, source: impl FnOnce(C) -> Source) -> HaiResult<RedisCache> {
        RedisCache::connect(RedisConfig {
            client: source(self.client),
            keyPrefix: self.keyPrefix,
            timeout: self.timeout,
        })
    }
}
impl CacheConfig for RedisConfig {
    type Handle = RedisCache;
    fn connect(self, _: &Cache) -> HaiResult<RedisCache> {
        self.connect_to(Source::Single)
    }
}
#[cfg(feature = "topology")]
impl CacheConfig for RedisClusterConfig {
    type Handle = RedisCache;
    fn connect(self, _: &Cache) -> HaiResult<RedisCache> {
        self.connect_to(|c| Source::Cluster(Box::new(c)))
    }
}
#[cfg(feature = "topology")]
impl CacheConfig for RedisSentinelConfig {
    type Handle = RedisCache;
    fn connect(self, _: &Cache) -> HaiResult<RedisCache> {
        self.connect_to(|c| Source::Sentinel(Box::new(Mutex::new(c))))
    }
}
