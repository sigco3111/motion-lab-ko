export function makeSound(){return new Proxy({},{get(){return ()=>false}})}
