import { hasFeature, hasFeatureFor } from '@core/constant/seanceScope';
import type { EntityType } from '@service-properties/generated/schemas/entityType';
import { SYSTEM_PROPERTY_IDS } from '../identifiers';
import type { PropertyDefinitionDomain } from '../types';
import { isFrozenCompanyDealDefinition } from './company-deal-fields';

const EMAIL_PROPERTY_IDS: ReadonlySet<string> = new Set([
  SYSTEM_PROPERTY_IDS.SENDER,
  SYSTEM_PROPERTY_IDS.RECIPIENTS,
  SYSTEM_PROPERTY_IDS.SUBJECT,
]);

/** Whether this build offers the feature that items of `type` belong to. */
export function isEntityTypeOffered(type: string | null | undefined): boolean {
  if (!type) return true;
  if (type === 'THREAD') return hasFeature('email');
  if (type === 'CALL_RECORD') return hasFeature('calls');
  return hasFeatureFor(type.toLowerCase());
}

/** Whether this build offers a property: no mail field, no link to left-out items. */
export function isPropertyOffered(property: {
  id: string;
  specificEntityType?: string | null;
}): boolean {
  if (EMAIL_PROPERTY_IDS.has(property.id) && !hasFeature('email')) return false;
  return isEntityTypeOffered(property.specificEntityType);
}

/**
 * Whether a generic property picker offers this definition to an entity of
 * `forEntityType`. Project is offered only with `includeProject`.
 */
export function isPickableProperty(
  property: PropertyDefinitionDomain,
  options: { includeProject?: boolean; forEntityType?: EntityType } = {}
): boolean {
  // Tag definitions are managed through the dedicated Tags UI.
  if (property.valueType === 'TAG') return false;

  if (!isPropertyOffered(property)) return false;

  // Entity panels show Project separately; explicit draft catalogs can include it.
  if (property.id === SYSTEM_PROPERTY_IDS.PROJECT && !options.includeProject)
    return false;

  // Start Date has its own pill beside Due Date and its own row.
  if (property.id === SYSTEM_PROPERTY_IDS.START_DATE) return false;

  // Time logged is the sum of a task's time entries, never set by hand.
  if (property.id === SYSTEM_PROPERTY_IDS.TIME_LOGGED) return false;

  // Company deal fields live on pipeline entries and are write-frozen on companies.
  return !isFrozenCompanyDealDefinition(options.forEntityType, property);
}
