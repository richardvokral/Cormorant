import * as THREE from 'three';

const ID = new THREE.Quaternion();

/**
 * Kost, kterou otáčíme v osách ptáka (x vpravo, y nahoru, -z dopředu) bez ohledu na to,
 * jak je natočená v Blenderu. Díky tomu se model dá předělat a kód animace zůstane.
 */
export class Joint {
  private pre: THREE.Quaternion;
  private post: THREE.Quaternion;
  private rest: THREE.Vector3;
  /** Pózy z Blenderu převedené do os ptáka. */
  fold = ID;
  dry = ID;

  constructor(readonly bone: THREE.Object3D) {
    const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
    this.pre = parent.clone().invert();
    this.post = parent.clone().multiply(bone.quaternion);
    this.rest = bone.position.clone();
  }
  fromClip(q: THREE.Quaternion) {
    return this.pre.clone().invert().multiply(q).multiply(this.post.clone().invert());
  }
  set(d: THREE.Quaternion) {
    this.bone.quaternion.copy(this.pre).multiply(d).multiply(this.post);
  }
  move(v: THREE.Vector3) {
    this.bone.position.copy(v).applyQuaternion(this.pre).add(this.rest);
  }
}
