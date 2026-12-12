export type ContactType = 0 | 1

export interface Contact {
    name: string
    type: ContactType
    actionTime: string
}

export function conversationKey(contact: Pick<Contact, 'name' | 'type'>) {
    return `${contact.type}:${contact.name}`
}
