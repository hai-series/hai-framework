local key, owner, operation = KEYS[1], ARGV[1], ARGV[2]
local value = redis.call('get', key)
if not value then return 0 end

local depth = 1
local maxDepth = 9007199254740991
if value ~= owner then
  local storedOwner, storedDepth = string.match(value, '^(.-)|([1-9]%d*)$')
  if storedOwner ~= owner then return 0 end
  depth = tonumber(storedDepth)
  if depth < 2 or depth > maxDepth then return 0 end
end

if operation == 'extend' then
  return redis.call('expire', key, ARGV[3])
end
if operation == 'release' then
  if depth == 1 then return redis.call('del', key) end
  depth = depth - 1
else
  if depth == maxDepth then return 0 end
  depth = depth + 1
end

local nextValue = owner
if depth > 1 then nextValue = owner .. '|' .. string.format('%.0f', depth) end
redis.call('set', key, nextValue, 'KEEPTTL')
return 1
