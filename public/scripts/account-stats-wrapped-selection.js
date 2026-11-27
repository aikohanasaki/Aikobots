const MAX_SLIDES = 12;
const TARGET_ADAPTIVE_CATEGORIES = 3;
const MAX_FEATURES_PER_CHARACTER = 2;

function compareIds(left, right) {
    if (left.id === right.id) return 0;
    return left.id < right.id ? -1 : 1;
}

const byPriority = (left, right) => right.priority - left.priority || compareIds(left, right);
const byPosition = (left, right) => left.position - right.position || byPriority(left, right);

/** Checks whether a candidate can coexist with the selected adaptive slides. */
function canAdd(candidate, selected) {
    if (candidate.redundancyGroup && selected.some(slide => slide.redundancyGroup === candidate.redundancyGroup)) return false;
    if (!candidate.featuredCharacterId) return true;
    const features = selected.filter(slide => slide.featuredCharacterId === candidate.featuredCharacterId);
    return features.length < MAX_FEATURES_PER_CHARACTER
        && !features.some(slide => slide.insightCategory === candidate.insightCategory);
}

/** Finds the highest-priority compatible set of distinct categories for the requested depth. */
function reserveCategories(candidates, count, start = 0, selected = []) {
    if (selected.length === count) return selected;
    // At most three categories are reserved. If the registry grows substantially, pre-group candidates by category.
    for (let index = start; index <= candidates.length - (count - selected.length); index++) {
        const candidate = candidates[index];
        if (selected.some(slide => slide.insightCategory === candidate.insightCategory) || !canAdd(candidate, selected)) continue;
        const result = reserveCategories(candidates, count, index + 1, [...selected, candidate]);
        if (result) return result;
    }
    return null;
}

/** Selects from eligible, scored candidates under length, variety, and spotlight constraints. */
export function selectWrappedCandidates(candidates) {
    const ranked = [...candidates].sort(byPriority);
    const closing = ranked.filter(slide => slide.category === 'closing').slice(0, 1);
    const foundation = ranked.filter(slide => slide.category === 'foundation').slice(0, MAX_SLIDES - closing.length);
    const capacity = MAX_SLIDES - foundation.length - closing.length;
    const adaptive = ranked.filter(slide => slide.category === 'adaptive');
    const categories = new Set(adaptive.map(slide => slide.insightCategory));
    let chosen;
    for (let count = Math.min(TARGET_ADAPTIVE_CATEGORIES, capacity, categories.size); !chosen; count--) {
        chosen = reserveCategories(adaptive, count);
    }
    for (const candidate of adaptive) {
        if (chosen.length === capacity) break;
        if (!chosen.includes(candidate) && canAdd(candidate, chosen)) chosen.push(candidate);
    }
    return [...foundation.sort(byPosition), ...chosen.sort(byPosition), ...closing];
}
