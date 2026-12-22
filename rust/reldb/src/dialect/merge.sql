(WITH RECURSIVE
      patch_steps AS (
        SELECT ordinality AS step,
          ARRAY(SELECT jsonb_array_elements_text(item->'path')) AS path,
          item->'value' AS value, (item->>'object')::boolean AS object
        FROM jsonb_array_elements(?::jsonb) WITH ORDINALITY AS input(item, ordinality)
      ),
      merged(step, document) AS (
        SELECT 0::bigint, CASE WHEN jsonb_typeof({column}) = 'object' THEN {column} ELSE '{}'::jsonb END
        UNION ALL
        SELECT patch_steps.step,
          CASE
            WHEN patch_steps.object THEN jsonb_set(merged.document, patch_steps.path,
              CASE WHEN jsonb_typeof(merged.document #> patch_steps.path) = 'object'
                THEN merged.document #> patch_steps.path ELSE '{}'::jsonb END, true)
            WHEN patch_steps.value = 'null'::jsonb THEN merged.document #- patch_steps.path
            ELSE jsonb_set(merged.document, patch_steps.path, patch_steps.value, true)
          END
        FROM merged JOIN patch_steps ON patch_steps.step = merged.step + 1
      )
      SELECT document FROM merged ORDER BY step DESC LIMIT 1)
