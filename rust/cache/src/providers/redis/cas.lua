local current = redis.call('get', KEYS[1])
if ARGV[1] == 'missing' then
  if current then return 0 end
elseif current ~= ARGV[2] then return 0 end
if ARGV[3] == 'delete' then
  redis.call('del', KEYS[1])
elseif ARGV[5] == 'keep' then
  redis.call('set', KEYS[1], ARGV[4], 'KEEPTTL')
elseif ARGV[5] == 'px' then
  redis.call('set', KEYS[1], ARGV[4], 'PX', ARGV[6])
else
  redis.call('set', KEYS[1], ARGV[4])
end
return 1
