export interface EditChange { field: string; label: string; from: string; to: string }
export function editChanges(live: object, edit: object): EditChange[];
